import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class EphemerisApi implements ICredentialType {
	name = 'ephemerisApi';

	displayName = 'Ephemeris API';

	icon: Icon = {
		light: 'file:../nodes/Ephemeris/ephemeris.svg',
		dark: 'file:../nodes/Ephemeris/ephemeris.dark.svg',
	};

	documentationUrl = 'https://ephemeris.cascade.industries/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'pc_live_...',
			description:
				'Create a key in the Ephemeris dashboard. Anyone holding the key can spend the account credits, so use a separate key per integration.',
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
			baseURL: 'https://ephemeris.cascade.industries/api/v1',
			url: '/balance',
			method: 'GET',
		},
	};
}
