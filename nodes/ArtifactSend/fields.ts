import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

// The emails and domains typed in 'Only These People'. The API leaves out entries it cannot read, and an empty list lets
// everyone in, so both are refused here instead of making a link more open than the person meant.
export function peopleList(
	context: IExecuteFunctions,
	itemIndex: number,
	value: unknown,
): string[] {
	const people = (Array.isArray(value) ? value : String(value ?? '').split(/[\s,;]+/))
		.map((entry) => String(entry).trim().toLowerCase())
		.filter(Boolean);
	if (!people.length) {
		throw new NodeOperationError(
			context.getNode(),
			"'Only These People' is empty. Add an email or a domain, or remove the field.",
			{ itemIndex },
		);
	}
	const wrong = people.find(
		(entry) => !/^(@?[a-z0-9.-]+\.[a-z]{2,}|[^\s@]+@[a-z0-9.-]+\.[a-z]{2,})$/.test(entry),
	);
	if (wrong) {
		throw new NodeOperationError(
			context.getNode(),
			`"${wrong}" in 'Only These People' is not an email or a domain such as @example.com`,
			{ itemIndex },
		);
	}
	return people;
}

export const textList = (value: unknown): string[] =>
	(Array.isArray(value) ? value : String(value ?? '').split(','))
		.map((entry) => String(entry).trim())
		.filter(Boolean);

// Minutes between UTC and a time zone at one moment.
function offsetAt(moment: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(moment);
	const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
	const local = Date.UTC(
		part('year'),
		part('month') - 1,
		part('day'),
		part('hour'),
		part('minute'),
		part('second'),
	);
	return local - Math.floor(moment / 1000) * 1000;
}

// A date and time from n8n as the API takes it. One without a time zone is in the workflow's time zone.
export function toIso(context: IExecuteFunctions, itemIndex: number, value: unknown): string {
	const text =
		value !== null && typeof value === 'object'
			? String((JSON.parse(JSON.stringify({ value })) as IDataObject).value)
			: String(value ?? '').trim();
	const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) && text.includes(':');
	const plain = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(text);
	let time = NaN;
	if (hasZone) {
		time = Date.parse(text);
	} else if (plain) {
		const asUtc = Date.parse(`${text.replace(' ', 'T')}${text.length > 10 ? 'Z' : 'T00:00:00Z'}`);
		if (!Number.isNaN(asUtc)) {
			const timeZone = context.getTimezone();
			// Twice, so a time close to a clock change gets the offset that applies then.
			time = asUtc - offsetAt(asUtc - offsetAt(asUtc, timeZone), timeZone);
		}
	}
	if (Number.isNaN(time)) {
		throw new NodeOperationError(
			context.getNode(),
			"'Closes At' must be a date and time, such as 2030-01-31T17:00:00",
			{ itemIndex },
		);
	}
	return new Date(time).toISOString();
}

// Who can open a link or a data room, from the fields a person filled in.
export function accessBody(
	context: IExecuteFunctions,
	itemIndex: number,
	fields: IDataObject,
): IDataObject {
	const access: IDataObject = {};
	if (fields.access && fields.access !== 'default') access.mode = fields.access;
	if (fields.removeAllow) access.allow = [];
	// A field that is there but came in empty (an expression with no value) is refused, never read as "no limit".
	if ('allow' in fields) access.allow = peopleList(context, itemIndex, fields.allow);
	if (fields.removeExpiry) access.expiresAt = null;
	if ('expiresAt' in fields) access.expiresAt = toIso(context, itemIndex, fields.expiresAt);
	if (fields.download !== undefined) access.download = fields.download;
	if (fields.notify !== undefined) access.notify = fields.notify;
	return access;
}

const accessOf = (thing: IDataObject) => (thing.access ?? {}) as IDataObject;

export function simpleLink(link: IDataObject): IDataObject {
	const recipient = (link.recipient ?? {}) as IDataObject;
	return {
		id: link.id,
		url: link.url,
		title: link.title,
		accessMode: accessOf(link).mode,
		expiresAt: accessOf(link).expiresAt,
		recipientName: recipient.name ?? null,
		recipientEmail: recipient.email ?? null,
		disabled: link.disabled,
		views: link.views,
		lastViewedAt: link.lastViewedAt,
	};
}

export function simpleReport(report: IDataObject): IDataObject {
	const people = ((report.people ?? []) as IDataObject[])
		.map((person) => ({
			email: person.email,
			name: person.name,
			readPercent: person.readPercent,
			activeSeconds: person.activeSeconds,
			visits: person.visits,
			lastOpenedAt: person.lastOpenedAt,
		}))
		.sort((a, b) => String(b.lastOpenedAt ?? '').localeCompare(String(a.lastOpenedAt ?? '')));
	return {
		id: report.id,
		title: report.title,
		url: report.url,
		views: report.views,
		readers: report.readers,
		downloads: report.downloads,
		averageActiveSeconds: report.averageActiveSeconds,
		finishedPercent: report.finishedPercent,
		lastReader: people[0] ?? null,
		people,
	};
}

export function simpleRoom(room: IDataObject): IDataObject {
	const documents = room.documents as IDataObject[] | undefined;
	return {
		id: room.id,
		url: room.url,
		name: room.name,
		accessMode: accessOf(room).mode,
		disabled: room.disabled,
		documentCount: documents?.length ?? room.documentCount,
		...(documents ? { documents: documents.map(({ id, title }) => ({ id, title })) } : {}),
		views: room.views,
		lastViewedAt: room.lastViewedAt,
		createdAt: room.createdAt,
	};
}

// One row per reader, with why to follow up with them now when there is a reason.
export function peopleRows(answer: IDataObject): IDataObject[] {
	const same = (a: IDataObject, b: IDataObject) =>
		a.email ? a.email === b.email : !!a.linkId && a.linkId === b.linkId;
	const followUp = (answer.followUp ?? []) as IDataObject[];
	return ((answer.people ?? []) as IDataObject[]).map((person) => {
		const why = followUp.find((row) => same(person, row))?.why as string[] | undefined;
		return {
			name: person.name,
			email: person.email,
			company: person.company,
			visits: person.visits,
			activeSeconds: person.activeSeconds,
			lastOpenedAt: person.lastOpenedAt,
			followUpNow: !!why,
			followUpWhy: why?.join(', ') || null,
			linkId: person.linkId,
			files: person.files,
		};
	});
}
