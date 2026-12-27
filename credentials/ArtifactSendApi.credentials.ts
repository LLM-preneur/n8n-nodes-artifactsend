import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class ArtifactSendApi implements ICredentialType {
	name = 'artifactSendApi';

	displayName = 'ArtifactSend API';

	icon: Icon = { light: 'file:artifactsend.svg', dark: 'file:artifactsend.dark.svg' };

	documentationUrl = 'https://artifactsend.com/developers';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'as_...',
			description:
				'Make a key at <a href="https://artifactsend.com/app/api" target="_blank">artifactsend.com/app/api</a>. It starts with as_ and is shown once. The key acts as you, in the space you have open in ArtifactSend.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://artifactsend.com/api/v1',
			url: '/me',
			method: 'GET',
			headers: { 'X-Client': 'n8n' },
		},
	};
}
