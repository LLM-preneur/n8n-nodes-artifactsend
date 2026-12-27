import { createHash } from 'node:crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodeParameterResourceLocator,
	JsonObject,
} from 'n8n-workflow';
import { jsonParse, NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

const BASE = 'https://artifactsend.com/api/v1';

// One page of GET /artifacts holds at most this many.
const PAGE = 200;

// Files up to this size go inside the request. Larger ones go up in parts first.
const INLINE_MAX = 20 * 1024 * 1024;

// How often to wait when the API asks to slow down, and the longest wait it may ask for.
const MAX_WAITS = 3;
const MAX_WAIT_SECONDS = 60;

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

interface RequestExtras {
	body?: IDataObject | Buffer;
	qs?: IDataObject;
	headers?: IDataObject;
	itemIndex?: number;
	// Wait and try again when over the per-minute limit. Only while a workflow runs.
	wait?: boolean;
}

interface ApiResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

export async function apiRequest(
	context: Context,
	method: IHttpRequestMethods,
	path: string,
	extras: RequestExtras = {},
): Promise<IDataObject> {
	const { body, qs, headers, itemIndex, wait } = extras;
	const raw = Buffer.isBuffer(body);
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE}${path}`,
		qs,
		body,
		headers: {
			'X-Client': 'n8n',
			...(raw ? { 'Content-Type': 'application/octet-stream' } : {}),
			...headers,
		},
		json: !raw,
		returnFullResponse: true,
		// The API explains every refusal in plain words, so its answer is read here and shown as is.
		ignoreHttpStatusErrors: true,
	};

	for (let waits = 0; ; waits++) {
		let response: ApiResponse;
		try {
			response = (await context.helpers.httpRequestWithAuthentication.call(
				context,
				'artifactSendApi',
				options,
			)) as ApiResponse;
		} catch (error) {
			throw new NodeApiError(context.getNode(), error as JsonObject, { itemIndex });
		}

		const answer = readBody(response.body);
		if (response.statusCode < 400) return answer;

		const problem = (answer.error ?? {}) as IDataObject;
		const seconds = Number(response.headers['retry-after']);
		if (
			wait &&
			response.statusCode === 429 &&
			waits < MAX_WAITS &&
			seconds > 0 &&
			seconds <= MAX_WAIT_SECONDS
		) {
			await sleep(seconds * 1000);
			continue;
		}

		throw new NodeApiError(context.getNode(), problem as JsonObject, {
			message: String(problem.message ?? `ArtifactSend answered ${response.statusCode}.`),
			description: problem.requestId ? `Request ID ${String(problem.requestId)}` : undefined,
			httpCode: String(response.statusCode),
			itemIndex,
		});
	}
}

function readBody(body: unknown): IDataObject {
	if (typeof body === 'string') return jsonParse<IDataObject>(body, { fallbackValue: {} });
	return (body ?? {}) as IDataObject;
}

// A POST that can be tried again without doing it twice. The key is the same when n8n retries this item in this run,
// and different for any other item, run, workflow or content.
export async function createOnce(
	context: IExecuteFunctions,
	itemIndex: number,
	path: string,
	body: IDataObject,
): Promise<IDataObject> {
	const executionId = context.getExecutionId();
	const headers: IDataObject = {};
	if (executionId) {
		const run = context.getWorkflowDataProxy(itemIndex).$runIndex;
		headers['Idempotency-Key'] = createHash('sha256')
			.update(
				JSON.stringify([
					context.getInstanceId(),
					context.getWorkflow().id,
					executionId,
					context.getNode().id,
					run,
					itemIndex,
					path,
					body,
				]),
			)
			.digest('hex');
	}
	return await apiRequest(context, 'POST', path, { body, headers, itemIndex, wait: true });
}

// Every link of the space, or the first `limit`, newest first.
export async function listLinks(
	context: IExecuteFunctions,
	itemIndex: number,
	limit: number,
	query: string,
): Promise<IDataObject[]> {
	const rows: IDataObject[] = [];
	for (;;) {
		const page = await apiRequest(context, 'GET', '/artifacts', {
			qs: {
				limit: Math.min(PAGE, limit - rows.length),
				offset: rows.length,
				...(query ? { query } : {}),
			},
			itemIndex,
			wait: true,
		});
		const data = (page.data ?? []) as IDataObject[];
		rows.push(...data);
		if (!page.hasMore || !data.length || rows.length >= limit) return rows;
	}
}

// The part of an address the API can look up: "ab12cd34" from https://artifactsend.com/d/ab12cd34, or the ID from the
// address of its page in the app.
function linkRef(value: string): string {
	return (
		/\/(?:d|e)\/([\w-]+)/.exec(value)?.[1] ??
		/\/app\/l\/([\w-]+)/.exec(value)?.[1] ??
		(/^[\w-]{1,64}$/.test(value) ? value : '')
	);
}

function roomRef(value: string): string {
	return /\/app\/rooms\/([\w-]+)/.exec(value)?.[1] ?? (/^[\w-]{1,64}$/.test(value) ? value : '');
}

const located = (context: IExecuteFunctions, name: string, itemIndex: number) => {
	const locator = context.getNodeParameter(name, itemIndex) as INodeParameterResourceLocator;
	return String(locator.value ?? '').trim();
};

// Runs a call for the link picked in 'Link', whichever way it was given.
export async function withLink<T>(
	context: IExecuteFunctions,
	itemIndex: number,
	call: (ref: string) => Promise<T>,
): Promise<T> {
	const value = located(context, 'link', itemIndex);
	const ref = linkRef(value);
	if (!ref) {
		throw new NodeOperationError(
			context.getNode(),
			"'Link' must be a link from ArtifactSend or its ID",
			{ itemIndex },
		);
	}
	try {
		return await call(ref);
	} catch (error) {
		// The API looks a link up by its ID or its short address, not by a custom name, so a custom name is found in the list.
		if (!(error instanceof NodeApiError) || error.httpCode !== '404' || !value.includes('/d/')) {
			throw new NodeApiError(context.getNode(), error as JsonObject);
		}
		const named = (await listLinks(context, itemIndex, Infinity, '')).find(
			(link) => link.linkName === ref,
		);
		if (!named) throw new NodeApiError(context.getNode(), error as unknown as JsonObject);
		return await call(named.id as string);
	}
}

export async function listRooms(
	context: IExecuteFunctions | ILoadOptionsFunctions,
	itemIndex?: number,
): Promise<IDataObject[]> {
	const answer = await apiRequest(context, 'GET', '/rooms', {
		itemIndex,
		wait: itemIndex !== undefined,
	});
	return (answer.data ?? []) as IDataObject[];
}

// The ID of the data room picked in 'Data Room'. The API takes only IDs, so a pasted link is found in the list.
export async function roomId(context: IExecuteFunctions, itemIndex: number): Promise<string> {
	const value = located(context, 'room', itemIndex);
	const slug = /\/r\/([\w-]+)/.exec(value)?.[1];
	if (slug) {
		const room = (await listRooms(context, itemIndex)).find((r) =>
			String(r.url).endsWith(`/r/${slug}`),
		);
		if (room) return room.id as string;
		throw new NodeOperationError(context.getNode(), 'No data room with that link in your space', {
			itemIndex,
		});
	}
	const ref = roomRef(value);
	if (!ref) {
		throw new NodeOperationError(
			context.getNode(),
			"'Data Room' must be a data room link from ArtifactSend or its ID",
			{ itemIndex },
		);
	}
	return ref;
}

// The file in a binary field, as the API takes it.
export async function fileInput(
	context: IExecuteFunctions,
	itemIndex: number,
	field: string,
	givenName: string,
): Promise<IDataObject> {
	const binary = context.helpers.assertBinaryData(itemIndex, field);
	const data = await context.helpers.getBinaryDataBuffer(itemIndex, field);
	let name = givenName.trim() || binary.fileName || 'file';
	if (!/\.[A-Za-z0-9]{2,5}$/.test(name)) {
		if (!binary.fileExtension) {
			throw new NodeOperationError(
				context.getNode(),
				"Say what kind of file this is. Add 'File Name' with its extension, such as proposal.pdf.",
				{ itemIndex },
			);
		}
		name = `${name}.${binary.fileExtension}`;
	}
	if (data.length <= INLINE_MAX) return { name, base64: data.toString('base64') };

	const upload = await apiRequest(context, 'POST', '/uploads', {
		body: { name, sizeBytes: data.length },
		itemIndex,
		wait: true,
	});
	const size = upload.partBytes as number;
	for (let part = 0; part * size < data.length; part++) {
		await apiRequest(context, 'PUT', `/uploads/${upload.id as string}/parts/${part}`, {
			body: data.subarray(part * size, (part + 1) * size),
			itemIndex,
			wait: true,
		});
	}
	return { name, upload: upload.id };
}
