import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { apiRequest } from './api';

// What is kept for each subscription, by its ID. Every event has its own subscription with its own secret.
type Subscriptions = Record<string, { event: string; secret: string }>;

// A delivery signed longer ago than this is refused, so an old one cannot be sent again by someone else.
const MAX_AGE_SECONDS = 5 * 60;

// True when it is gone, also when it was gone before (removed in ArtifactSend, or its API key was removed).
async function unsubscribe(context: IHookFunctions, id: string): Promise<boolean> {
	try {
		await apiRequest(context, 'DELETE', `/hooks/${id}`);
	} catch (error) {
		if (error instanceof NodeApiError && ['401', '404'].includes(error.httpCode ?? '')) return true;
		context.logger.warn(`ArtifactSend subscription ${id} could not be removed`, {
			error: (error as Error).message,
		});
		return false;
	}
	return true;
}

function signedByUs(header: unknown, secret: string, body: Buffer): boolean {
	const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(String(header ?? ''));
	if (!match) return false;
	if (Math.abs(Date.now() / 1000 - Number(match[1])) > MAX_AGE_SECONDS) return false;
	const expected = createHmac('sha256', secret).update(`${match[1]}.`).update(body).digest();
	return timingSafeEqual(expected, Buffer.from(match[2], 'hex'));
}

export class ArtifactSendTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ArtifactSend Trigger',
		name: 'artifactSendTrigger',
		icon: { light: 'file:artifactsend.svg', dark: 'file:artifactsend.dark.svg' },
		group: ['trigger'],
		version: [1],
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when someone opens, reads or answers what you shared',
		defaults: { name: 'ArtifactSend Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'artifactSendApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['reader.finished'],
				description: 'What starts the workflow',
				options: [
					{
						name: 'Agreement Accepted',
						value: 'nda.accepted',
						description: 'When a visitor accepts the agreement of a data room',
					},
					{
						name: 'Comment Added',
						value: 'comment.added',
						description: 'When a reader comments on a document',
					},
					{
						name: 'Data Room Opened',
						value: 'room.opened',
						description: 'When a visitor opens a data room',
					},
					{
						name: 'File Downloaded',
						value: 'link.downloaded',
						description: 'When a reader downloads a file from a link or a data room',
					},
					{
						name: 'Form Submitted',
						value: 'form.submitted',
						description: 'When someone fills in one of your forms',
					},
					{
						name: 'Link Opened',
						value: 'link.opened',
						description: 'When someone opens a link for the first time',
					},
					{
						name: 'Question Asked',
						value: 'question.asked',
						description: 'When a reader asks a question on a link or in a data room',
					},
					{
						name: 'Reader Finished Reading',
						value: 'reader.finished',
						description:
							'When a reader leaves a link, with how far they read, how long, and when to follow up',
					},
					{
						name: 'Sale Made',
						value: 'sale.made',
						description: 'When a buyer pays to open one of your files',
					},
					{
						name: 'Voice Feedback Received',
						value: 'voice.received',
						description:
							'When a tester sends voice feedback on a prototype, with their words as text',
					},
				],
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { events: ['reader.finished'] } },
				options: [
					{
						displayName: 'Only When They Read to the End',
						name: 'onlyToTheEnd',
						type: 'boolean',
						default: true,
						description:
							"Whether to skip 'Reader Finished Reading' when the reader left before the end. Other events are not affected.",
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const target = new URL(this.getNodeWebhookUrl('default') as string).toString();
				const events = this.getNodeParameter('events') as string[];
				const data = this.getWorkflowStaticData('node');
				const known = (data.subscriptions ?? {}) as Subscriptions;

				const answer = await apiRequest(this, 'GET', '/hooks');
				const here = ((answer.data ?? []) as IDataObject[]).filter(
					(hook) => hook.target_url === target,
				);
				const ready =
					here.length === events.length &&
					here.every((hook) => known[hook.id as string] && events.includes(hook.event as string));
				if (ready) return true;

				// Left from an earlier setup of this same node, with other events or a secret we no longer have.
				for (const hook of here) await unsubscribe(this, hook.id as string);
				delete data.subscriptions;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const target = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];
				if (!events.length) {
					throw new NodeOperationError(this.getNode(), "Pick at least one event under 'Events'");
				}
				const made: Subscriptions = {};
				try {
					for (const event of events) {
						const hook = await apiRequest(this, 'POST', '/hooks', {
							body: { event, target_url: target },
						});
						made[hook.id as string] = { event, secret: hook.secret as string };
					}
				} catch (error) {
					// All or none, so no event keeps arriving for a workflow that did not start.
					for (const id of Object.keys(made)) await unsubscribe(this, id);
					throw new NodeApiError(this.getNode(), error as JsonObject);
				}
				this.getWorkflowStaticData('node').subscriptions = made;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const left = { ...((data.subscriptions ?? {}) as Subscriptions) };
				for (const id of Object.keys(left)) {
					if (await unsubscribe(this, id)) delete left[id];
				}
				if (Object.keys(left).length) {
					data.subscriptions = left;
					return false;
				}
				delete data.subscriptions;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const headers = this.getHeaderData();
		const known = (this.getWorkflowStaticData('node').subscriptions ?? {}) as Subscriptions;
		const subscription = known[String(headers['x-artifactsend-subscription'] ?? '')];
		const { rawBody } = this.getRequestObject();

		if (
			!subscription ||
			!rawBody ||
			!signedByUs(headers['x-artifactsend-signature'], subscription.secret, rawBody)
		) {
			this.getResponseObject().status(401).send('The signature does not match.').end();
			return { noWebhookResponse: true };
		}

		const event = this.getBodyData();
		if (event.event === 'reader.finished') {
			const { onlyToTheEnd } = this.getNodeParameter('options', {}) as IDataObject;
			if (onlyToTheEnd && !(event.visit as IDataObject | undefined)?.finished) {
				return { webhookResponse: 'OK' };
			}
		}
		return { workflowData: [this.helpers.returnJsonArray(event)] };
	}
}
