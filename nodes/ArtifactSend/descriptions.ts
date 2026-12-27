import type { IDisplayOptions, INodeProperties } from 'n8n-workflow';

const accessOptions = [
	{
		name: 'Anyone Who Gives a Real Email',
		value: 'email',
		description: 'Readers type their email first, so you know who read it',
	},
	{
		name: 'Anyone With the Link',
		value: 'public',
		description: 'Readers are not asked who they are',
	},
	{
		name: 'Only People Who Prove Their Email',
		value: 'verified',
		description: 'Readers sign in with Google or type a 6-digit code',
	},
];

const shareAccessOptions = [
	...accessOptions,
	{
		name: 'Same as in Your ArtifactSend Settings',
		value: 'default',
		description: 'Use the default of your space',
	},
];

const allowField: INodeProperties = {
	displayName: 'Only These People',
	name: 'allow',
	type: 'string',
	default: '',
	placeholder: 'e.g. dana@example.com, @example.com',
	description:
		'Emails or domains, separated by commas. Only they can open it, after they prove their email.',
};

const expiresField: INodeProperties = {
	displayName: 'Closes At',
	name: 'expiresAt',
	type: 'dateTime',
	default: '',
	description: 'Nobody can open it after this time. Uses the time zone of the workflow.',
};

const downloadField: INodeProperties = {
	displayName: 'Allow Downloads',
	name: 'download',
	type: 'boolean',
	default: false,
	description: 'Whether readers get a Download button for a PDF, Office file, image or video',
};

const notifyField: INodeProperties = {
	displayName: 'Email Me When It Is Opened',
	name: 'notify',
	type: 'boolean',
	default: true,
	description: 'Whether ArtifactSend emails you the first time someone opens it',
};

const returnAll = (resource: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: [resource], operation: ['getAll'] } },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: { show: { resource: [resource], operation: ['getAll'], returnAll: [false] } },
		description: 'Max number of results to return',
	},
];

const linkField = (show: IDisplayOptions['show']): INodeProperties => ({
	displayName: 'Link',
	name: 'link',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	displayOptions: { show },
	description: 'A link made for one person is not in the list. Use its URL or ID.',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a link...',
			typeOptions: { searchListMethod: 'searchLinks', searchable: true },
		},
		{
			displayName: 'By URL',
			name: 'url',
			type: 'string',
			placeholder: 'e.g. https://artifactsend.com/d/ab12cd34',
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. k3v9x2m7q4tz',
		},
	],
});

const simplifyField = (show: IDisplayOptions['show']): INodeProperties => ({
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	displayOptions: { show },
	description: 'Whether to return a simplified version of the response instead of the raw data',
});

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Data Room', value: 'dataRoom' },
			{ name: 'Link', value: 'link' },
			{ name: 'Person', value: 'person' },
		],
		default: 'link',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['link'] } },
		options: [
			{
				name: 'Create for a Person',
				value: 'createForPerson',
				action: 'Create link for a person',
				description: 'Create another link to the same file for one person, with its own report',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get link',
				description: 'Retrieve a link and its settings',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many links',
				description: 'Retrieve a list of links, newest first',
			},
			{
				name: 'Get Report',
				value: 'getReport',
				action: 'Get link report',
				description: 'Retrieve who read a link, for how long and how far',
			},
			{
				name: 'Replace Document',
				value: 'replace',
				action: 'Replace document behind a link',
				description: 'Put a new version behind a link you already sent, so the link stays the same',
			},
			{
				name: 'Share',
				value: 'share',
				action: 'Share document as link',
				description: 'Create a link for a file, a web address, HTML or Markdown',
			},
			{
				name: 'Turn Off',
				value: 'turnOff',
				action: 'Turn off link',
				description: 'Close a link so nobody can open it. Its report stays.',
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update link',
				description: 'Change who can open a link, when it closes and more',
			},
		],
		default: 'share',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['dataRoom'] } },
		options: [
			{
				name: 'Add Document',
				value: 'addDocument',
				action: 'Add document to data room',
				description: 'Put a document you shared before in a data room',
			},
			{
				name: 'Create',
				value: 'create',
				action: 'Create data room',
				description: 'Create one link for several documents',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many data rooms',
				description: 'Retrieve a list of data rooms, newest first',
			},
			{
				name: 'Get Report',
				value: 'getReport',
				action: 'Get data room report',
				description: 'Retrieve who read which document in a data room',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['person'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many people',
				description: 'Retrieve everyone who read your links and who to follow up with',
			},
		],
		default: 'getAll',
	},

	// ---- Pick a data room or a link
	{
		displayName: 'Data Room',
		name: 'room',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: { show: { resource: ['dataRoom'], operation: ['addDocument', 'getReport'] } },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				placeholder: 'Select a data room...',
				typeOptions: { searchListMethod: 'searchRooms', searchable: true },
			},
			{
				displayName: 'By URL',
				name: 'url',
				type: 'string',
				placeholder: 'e.g. https://artifactsend.com/r/ab12cd34',
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. k3v9x2m7q4tz',
			},
		],
	},
	linkField({ resource: ['dataRoom'], operation: ['addDocument'] }),
	linkField({
		resource: ['link'],
		operation: ['createForPerson', 'get', 'getReport', 'replace', 'turnOff', 'update'],
	}),

	// ---- Link: Share and Replace Document
	{
		displayName: 'What to Share',
		name: 'contentType',
		type: 'options',
		displayOptions: { show: { resource: ['link'], operation: ['replace', 'share'] } },
		options: [
			{
				name: 'File',
				value: 'file',
				description: 'PDF, Word, PowerPoint, Excel, CSV or image from an earlier step',
			},
			{ name: 'HTML', value: 'html', description: 'A complete HTML page' },
			{ name: 'Markdown', value: 'markdown', description: 'Text that becomes a clean page' },
			{
				name: 'Web Address',
				value: 'url',
				description: 'A public page, or the download link of a file',
			},
		],
		default: 'file',
	},
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		displayOptions: {
			show: { resource: ['link'], operation: ['replace', 'share'], contentType: ['file'] },
		},
		hint: 'The name of the input binary field with the file to share',
	},
	{
		displayName: 'HTML',
		name: 'html',
		type: 'string',
		typeOptions: { rows: 6 },
		default: '',
		required: true,
		displayOptions: {
			show: { resource: ['link'], operation: ['replace', 'share'], contentType: ['html'] },
		},
		description: 'A complete HTML page',
	},
	{
		displayName: 'Markdown',
		name: 'markdown',
		type: 'string',
		typeOptions: { rows: 6 },
		default: '',
		required: true,
		displayOptions: {
			show: { resource: ['link'], operation: ['replace', 'share'], contentType: ['markdown'] },
		},
		description: 'It becomes a clean page with headings, tables and code',
	},
	{
		displayName: 'Web Address',
		name: 'url',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. https://example.com/proposal.pdf',
		displayOptions: {
			show: { resource: ['link'], operation: ['replace', 'share'], contentType: ['url'] },
		},
		description: 'ArtifactSend fetches it once and keeps a copy, up to 100 MB',
	},
	{
		displayName: 'Who Can Open It',
		name: 'access',
		type: 'options',
		displayOptions: { show: { resource: ['link'], operation: ['share'] } },
		options: shareAccessOptions,
		default: 'email',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['link'], operation: ['share'] } },
		options: [
			downloadField,
			expiresField,
			notifyField,
			{
				displayName: 'File Name',
				name: 'fileName',
				type: 'string',
				default: '',
				placeholder: 'e.g. proposal.pdf',
				description:
					'With its extension. Leave it empty to use the name the file already has. Only for a file.',
			},
			{
				displayName: 'Folder',
				name: 'folder',
				type: 'string',
				default: '',
				placeholder: 'e.g. Proposals',
				description: 'The name of a folder you already have in ArtifactSend',
			},
			allowField,
			{
				displayName: 'Prototype',
				name: 'prototype',
				type: 'boolean',
				default: false,
				description:
					'Whether this is a page people try and react to. Testers get a Voice feedback button.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				placeholder: 'e.g. Proposal for Dana',
				description: 'What readers see. Leave it empty to use the title of the document.',
			},
		],
	},

	// ---- Link: Replace Document
	{
		displayName: 'Additional Fields',
		name: 'replaceFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['link'], operation: ['replace'] } },
		options: [
			{
				displayName: 'File Name',
				name: 'fileName',
				type: 'string',
				default: '',
				placeholder: 'e.g. report.pdf',
				description:
					'With its extension. Leave it empty to use the name the file already has. Only for a file.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				placeholder: 'e.g. Report, week 52',
				description: 'What readers see. Leave it empty to use the title of the new document.',
			},
		],
	},

	// ---- Link: Create for a Person
	{
		displayName: 'Name',
		name: 'personName',
		type: 'string',
		default: '',
		placeholder: 'e.g. Dana Lee',
		displayOptions: { show: { resource: ['link'], operation: ['createForPerson'] } },
		description: "Who the link is for. Fill in 'Name', 'Email' or both.",
	},
	{
		displayName: 'Email',
		name: 'personEmail',
		type: 'string',
		default: '',
		placeholder: 'e.g. dana@example.com',
		displayOptions: { show: { resource: ['link'], operation: ['createForPerson'] } },
		description: 'The email of the person the link is for. ArtifactSend does not write to them.',
	},
	{
		displayName: 'Only This Email Can Open It',
		name: 'onlyThem',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: ['link'], operation: ['createForPerson'] } },
		description:
			"Whether the reader must prove this email with Google or a 6-digit code first. Needs 'Email'.",
	},

	// ---- Link: Update
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['link'], operation: ['update'] } },
		options: [
			downloadField,
			expiresField,
			notifyField,
			{
				displayName: 'Folder',
				name: 'folder',
				type: 'string',
				default: '',
				placeholder: 'e.g. Proposals',
				description:
					'The name of a folder you already have in ArtifactSend. Leave it empty to take the link out of its folder.',
			},
			allowField,
			{
				displayName: "Remove 'Closes At'",
				name: 'removeExpiry',
				type: 'boolean',
				default: true,
				description: 'Whether to let the link stay open with no closing time',
			},
			{
				displayName: "Remove 'Only These People'",
				name: 'removeAllow',
				type: 'boolean',
				default: true,
				description: "Whether to clear the list, so 'Who Can Open It' alone decides",
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'What readers see, on every link to this file',
			},
			{
				displayName: 'Turned On',
				name: 'turnedOn',
				type: 'boolean',
				default: true,
				description: 'Whether readers can open the link. Turn it on to open a closed link again.',
			},
			{
				displayName: 'Who Can Open It',
				name: 'access',
				type: 'options',
				options: accessOptions,
				default: 'email',
			},
		],
	},

	// ---- Link: Get Many
	...returnAll('link'),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['link'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Title Contains',
				name: 'query',
				type: 'string',
				default: '',
				placeholder: 'e.g. proposal',
				description: 'Only links with these words in their title',
			},
		],
	},

	// ---- Data Room: Create
	{
		displayName: 'Name',
		name: 'roomName',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. Contract documents',
		displayOptions: { show: { resource: ['dataRoom'], operation: ['create'] } },
		description: 'What visitors see as the name of the data room',
	},
	{
		displayName: 'Additional Fields',
		name: 'roomFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['dataRoom'], operation: ['create'] } },
		options: [
			{
				displayName: 'Agreement',
				name: 'agreement',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Text visitors accept before they enter, such as a confidentiality agreement',
			},
			downloadField,
			expiresField,
			{
				displayName: 'Folders',
				name: 'folders',
				type: 'string',
				default: '',
				placeholder: 'e.g. Legal, Finance',
				description: 'Folders to make in the data room, separated by commas',
			},
			allowField,
			{
				displayName: 'Who Can Open It',
				name: 'access',
				type: 'options',
				options: accessOptions,
				default: 'verified',
			},
		],
	},

	// ---- Data Room: Add Document
	{
		displayName: 'Additional Fields',
		name: 'documentFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['dataRoom'], operation: ['addDocument'] } },
		options: [
			{
				displayName: 'Folder',
				name: 'folder',
				type: 'string',
				default: '',
				placeholder: 'e.g. Legal',
				description: 'The name of a folder in this data room. Leave it empty for the top.',
			},
		],
	},

	// ---- Data Room and Person: Get Many
	...returnAll('dataRoom'),
	...returnAll('person'),
	{
		displayName: 'Filters',
		name: 'personFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['person'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Contains',
				name: 'query',
				type: 'string',
				default: '',
				placeholder: 'e.g. dana@example.com',
				description: 'Only people with these words in their name, their email or a title they read',
			},
			{
				displayName: 'Last Days',
				name: 'days',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 365 },
				default: 30,
				description: 'How many days to look back, up to 365',
			},
			{
				displayName: 'Only People to Follow Up With Now',
				name: 'followUpOnly',
				type: 'boolean',
				default: true,
				description: 'Whether to return only people worth a note now, with the reason',
			},
		],
	},

	// ---- Shorter answers
	simplifyField({ resource: ['dataRoom'], operation: ['addDocument', 'create', 'getAll'] }),
	simplifyField({ resource: ['link'] }),
];
