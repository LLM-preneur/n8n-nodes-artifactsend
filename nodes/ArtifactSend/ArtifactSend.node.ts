import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { apiRequest, createOnce, fileInput, listLinks, listRooms, roomId, withLink } from './api';
import { properties } from './descriptions';
import { accessBody, peopleRows, simpleLink, simpleReport, simpleRoom, textList } from './fields';

export class ArtifactSend implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ArtifactSend',
		name: 'artifactSend',
		icon: { light: 'file:artifactsend.svg', dark: 'file:artifactsend.dark.svg' },
		group: ['output'],
		version: [1],
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Share documents as links, see who read them and know when to follow up',
		defaults: { name: 'ArtifactSend' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'artifactSendApi', required: true }],
		properties,
	};

	methods = {
		listSearch: {
			async searchLinks(
				this: ILoadOptionsFunctions,
				filter?: string,
				paginationToken?: string,
			): Promise<INodeListSearchResult> {
				const offset = Number(paginationToken ?? 0);
				const page = await apiRequest(this, 'GET', '/artifacts', {
					qs: { limit: 50, offset, ...(filter ? { query: filter } : {}) },
				});
				const links = (page.data ?? []) as IDataObject[];
				return {
					results: links.map((link) => ({
						name: link.title as string,
						value: link.id as string,
						url: link.url as string,
					})),
					paginationToken: page.hasMore ? String(offset + links.length) : undefined,
				};
			},

			async searchRooms(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const words = (filter ?? '').toLowerCase();
				const rooms = await listRooms(this);
				return {
					results: rooms
						.filter((room) => String(room.name).toLowerCase().includes(words))
						.map((room) => ({
							name: room.name as string,
							value: room.id as string,
							url: room.url as string,
						})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const rows =
					resource === 'link'
						? await runLink(this, i, operation)
						: resource === 'dataRoom'
							? await runRoom(this, i, operation)
							: await runPerson(this, i);
				out.push(...rows.map((json) => ({ json, pairedItem: { item: i } })));
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// n8n keeps an error that is already one of its own as it is, so the API's message is shown.
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}

const limitOf = (context: IExecuteFunctions, i: number) =>
	context.getNodeParameter('returnAll', i)
		? Infinity
		: (context.getNodeParameter('limit', i) as number);

async function runLink(
	context: IExecuteFunctions,
	i: number,
	operation: string,
): Promise<IDataObject[]> {
	const simplify = context.getNodeParameter('simplify', i) as boolean;
	const shape = (link: IDataObject) => (simplify ? simpleLink(link) : link);
	const extras = { itemIndex: i, wait: true };

	if (operation === 'share') {
		return [shape(await share(context, i))];
	}
	if (operation === 'replace') {
		return [shape(await replace(context, i))];
	}
	if (operation === 'getAll') {
		const { query } = context.getNodeParameter('filters', i) as IDataObject;
		const links = await listLinks(context, i, limitOf(context, i), String(query ?? '').trim());
		return links.map(shape);
	}
	if (operation === 'getReport') {
		const report = await withLink(
			context,
			i,
			async (ref) => await apiRequest(context, 'GET', `/links/${ref}/report`, extras),
		);
		return [simplify ? simpleReport(report) : report];
	}
	if (operation === 'createForPerson') {
		return [shape(await createForPerson(context, i))];
	}
	if (operation === 'get') {
		const link = await withLink(
			context,
			i,
			async (ref) => await apiRequest(context, 'GET', `/links/${ref}`, extras),
		);
		return [shape(link)];
	}

	const body = operation === 'turnOff' ? { disabled: true } : updateBody(context, i);
	const link = await withLink(
		context,
		i,
		async (ref) => await apiRequest(context, 'PATCH', `/links/${ref}`, { ...extras, body }),
	);
	return [shape(link)];
}

// The document itself, as the API takes it.
async function contentBody(
	context: IExecuteFunctions,
	i: number,
	fields: IDataObject,
): Promise<IDataObject> {
	const contentType = context.getNodeParameter('contentType', i) as string;
	const body: IDataObject = {};
	if (contentType === 'file') {
		const field = context.getNodeParameter('binaryPropertyName', i) as string;
		body.file = await fileInput(context, i, field, String(fields.fileName ?? ''));
	} else {
		const content = String(context.getNodeParameter(contentType, i) ?? '');
		if (!content.trim()) {
			throw new NodeOperationError(context.getNode(), 'The document is empty', {
				itemIndex: i,
				description: 'The content came in empty. Check the field and the step before this one.',
			});
		}
		body[contentType] = content;
	}
	return body;
}

// New content behind the link readers already have. Links made for one person show it too.
async function replace(context: IExecuteFunctions, i: number): Promise<IDataObject> {
	const fields = context.getNodeParameter('replaceFields', i) as IDataObject;
	const body = await contentBody(context, i, fields);
	if (fields.title) body.title = fields.title;
	const file = await artifactId(context, i);
	return await apiRequest(context, 'PUT', `/artifacts/${file}/content`, {
		body,
		itemIndex: i,
		wait: true,
	});
}

async function share(context: IExecuteFunctions, i: number): Promise<IDataObject> {
	const fields = context.getNodeParameter('additionalFields', i) as IDataObject;
	// Checked first, so a mistake in the fields is told before a large file goes up.
	const access = accessBody(context, i, {
		...fields,
		access: context.getNodeParameter('access', i) as string,
	});

	const body = await contentBody(context, i, fields);
	if (fields.title) body.title = fields.title;
	if (fields.folder) body.folder = fields.folder;
	if (fields.prototype !== undefined) body.prototype = fields.prototype;
	if (Object.keys(access).length) body.access = access;
	return await createOnce(context, i, '/artifacts', body);
}

async function createForPerson(context: IExecuteFunctions, i: number): Promise<IDataObject> {
	const name = String(context.getNodeParameter('personName', i) ?? '').trim();
	const email = String(context.getNodeParameter('personEmail', i) ?? '').trim();
	const onlyThem = context.getNodeParameter('onlyThem', i) as boolean;
	if (!name && !email) {
		throw new NodeOperationError(
			context.getNode(),
			"Who is it for? Fill in 'Name', 'Email' or both.",
			{ itemIndex: i },
		);
	}
	// Without an email the API would make a link that anyone past the usual door can open.
	if (onlyThem && !email) {
		throw new NodeOperationError(
			context.getNode(),
			"'Only This Email Can Open It' needs an 'Email'",
			{ itemIndex: i },
		);
	}
	const file = await artifactId(context, i);
	return await createOnce(context, i, `/artifacts/${file}/links`, {
		...(name ? { name } : {}),
		...(email ? { email } : {}),
		...(onlyThem ? { onlyThem } : {}),
	});
}

// The file behind the picked link. A link for one person points at the same file as the first one.
async function artifactId(context: IExecuteFunctions, i: number): Promise<string> {
	const link = await withLink(
		context,
		i,
		async (ref) => await apiRequest(context, 'GET', `/links/${ref}`, { itemIndex: i, wait: true }),
	);
	return String(link.artifactId);
}

function updateBody(context: IExecuteFunctions, i: number): IDataObject {
	const fields = context.getNodeParameter('updateFields', i) as IDataObject;
	const access = accessBody(context, i, fields);
	const body: IDataObject = {};
	if (fields.title) body.title = fields.title;
	if (fields.folder !== undefined) body.folder = fields.folder || null;
	if (fields.turnedOn !== undefined) body.disabled = !fields.turnedOn;
	if (Object.keys(access).length) body.access = access;
	if (!Object.keys(body).length) {
		throw new NodeOperationError(
			context.getNode(),
			"Nothing to change yet. Add a field under 'Update Fields'.",
			{ itemIndex: i },
		);
	}
	return body;
}

async function runRoom(
	context: IExecuteFunctions,
	i: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getReport') {
		const id = await roomId(context, i);
		return [await apiRequest(context, 'GET', `/rooms/${id}/report`, { itemIndex: i, wait: true })];
	}

	const simplify = context.getNodeParameter('simplify', i) as boolean;
	const shape = (room: IDataObject) => (simplify ? simpleRoom(room) : room);

	if (operation === 'getAll') {
		// The API answers with every data room at once.
		return (await listRooms(context, i)).slice(0, limitOf(context, i)).map(shape);
	}
	if (operation === 'addDocument') {
		const { folder } = context.getNodeParameter('documentFields', i) as IDataObject;
		const id = await roomId(context, i);
		const body = { artifacts: [await artifactId(context, i)], ...(folder ? { folder } : {}) };
		return [shape(await createOnce(context, i, `/rooms/${id}/documents`, body))];
	}

	const fields = context.getNodeParameter('roomFields', i) as IDataObject;
	const access = accessBody(context, i, fields);
	const folders = textList(fields.folders);
	const body: IDataObject = { name: context.getNodeParameter('roomName', i) as string };
	if (fields.agreement) body.agreement = fields.agreement;
	if (folders.length) body.folders = folders;
	if (Object.keys(access).length) body.access = access;
	return [shape(await createOnce(context, i, '/rooms', body))];
}

async function runPerson(context: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const { query, days, followUpOnly } = context.getNodeParameter('personFilters', i) as IDataObject;
	const answer = await apiRequest(context, 'GET', '/people', {
		qs: { ...(query ? { query } : {}), ...(days ? { days } : {}) },
		itemIndex: i,
		wait: true,
	});
	return peopleRows(answer)
		.filter((person) => !followUpOnly || person.followUpNow)
		.slice(0, limitOf(context, i));
}
