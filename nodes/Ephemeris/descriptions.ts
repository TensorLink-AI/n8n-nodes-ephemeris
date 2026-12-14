import type { INodeProperties } from 'n8n-workflow';

const forecastCreate = { resource: ['forecast'], operation: ['create'] };

export const ephemerisProperties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'Feedback', value: 'feedback' },
			{ name: 'Forecast', value: 'forecast' },
			{ name: 'Model', value: 'model' },
		],
		default: 'forecast',
	},

	// ---------------------------------------------------------------- operations
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['forecast'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Forecast one or more series (spends credits)',
				action: 'Create a forecast',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['model'] } },
		options: [
			{
				name: 'List',
				value: 'list',
				description: 'List the live model panel with capabilities, limits and prices',
				action: 'List models',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get Balance',
				value: 'getBalance',
				description: 'Get the credits available to spend now',
				action: 'Get balance',
			},
			{
				name: 'Get Usage',
				value: 'getUsage',
				description: 'List billed forecast request history, newest first',
				action: 'Get usage',
			},
		],
		default: 'getBalance',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['feedback'] } },
		options: [
			{
				name: 'Send',
				value: 'send',
				description: 'Send realized values for a past forecast (free)',
				action: 'Send feedback',
			},
		],
		default: 'send',
	},

	// ------------------------------------------------------------ forecast: create
	{
		displayName: 'Series Input',
		name: 'seriesInput',
		type: 'options',
		displayOptions: { show: forecastCreate },
		options: [
			{
				name: 'Values From a Field',
				value: 'field',
				description: 'One series, read from a field of the input item',
			},
			{
				name: 'Raw JSON',
				value: 'json',
				description: 'One or more series as a JSON array (up to 64 per call)',
			},
		],
		default: 'field',
	},
	{
		displayName: 'Values Field',
		name: 'valuesField',
		type: 'string',
		required: true,
		default: 'values',
		placeholder: 'values',
		description:
			'Name of the input field (dot notation allowed) holding the history, oldest first. Either an array of numbers or a comma-separated string.',
		displayOptions: { show: { ...forecastCreate, seriesInput: ['field'] } },
	},
	{
		displayName: 'Series (JSON)',
		name: 'seriesJson',
		type: 'json',
		required: true,
		default:
			'[\n  {\n    "values": [100.2, 101.4, 99.8, 103.1, 104.6, 102.2],\n    "freq": "D"\n  }\n]',
		description:
			'Array of series objects with values (oldest first), optional freq and optional covariates. Batch up to 64 series in one call. An object with a "series" array is also accepted.',
		displayOptions: { show: { ...forecastCreate, seriesInput: ['json'] } },
	},
	{
		displayName: 'Horizon',
		name: 'horizon',
		type: 'number',
		required: true,
		typeOptions: { minValue: 1, maxValue: 4096, numberPrecision: 0 },
		default: 14,
		description: 'Number of future steps to forecast, 1 to 4096',
		displayOptions: { show: forecastCreate },
	},
	{
		displayName: 'Mode',
		name: 'mode',
		type: 'options',
		required: true,
		displayOptions: { show: forecastCreate },
		options: [
			{
				name: 'Route',
				value: 'route',
				description: 'Ephemeris picks the best-suited model. The cheapest good default.',
			},
			{
				name: 'Ensemble',
				value: 'ensemble',
				description: 'Run every compatible model and combine them. Costs more.',
			},
			{
				name: 'Explicit',
				value: 'explicit',
				description: 'Run the single model you name',
			},
		],
		default: 'route',
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getModels' },
		required: true,
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { ...forecastCreate, mode: ['explicit'] } },
	},
	{
		displayName: 'Quantiles',
		name: 'quantiles',
		type: 'string',
		default: '0.1,0.5,0.9',
		placeholder: '0.1,0.5,0.9',
		description:
			'Comma-separated quantile levels strictly between 0 and 1 (up to 21). Leave empty to use the API default.',
		displayOptions: { show: forecastCreate },
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: false,
		description:
			'Whether to return one item per series with median, low and high arrays plus settled_mc and balance_mc, instead of the raw response. Needs the 0.5 quantile. Low and high are 0.1 and 0.9 when present, otherwise the lowest and highest levels.',
		displayOptions: { show: forecastCreate },
	},
	{
		displayName: 'Idempotency Key',
		name: 'idempotencyKey',
		type: 'string',
		default: '',
		placeholder: 'Auto-generated per item',
		description:
			'Sent as the Idempotency-Key header (8 to 128 characters: letters, digits, dot, underscore, colon, hyphen). Leave empty to generate a new key per item. Reusing a key with an identical body replays the stored result without charging; with a different body it is a 409.',
		displayOptions: { show: forecastCreate },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: forecastCreate },
		options: [
			{
				displayName: 'Combine',
				name: 'combine',
				type: 'options',
				options: [
					{
						name: 'Mixture',
						value: 'mixture',
						description: "Pool the models' predictive distributions",
					},
					{ name: 'Vincentize', value: 'vincentize', description: 'Average quantiles' },
				],
				default: 'mixture',
				description: 'How an ensemble combines models. Only used in ensemble mode.',
			},
			{
				displayName: 'Context Length',
				name: 'contextLen',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 16384, numberPrecision: 0 },
				default: 256,
				description:
					'Most recent points per variate to use, 1 to 16384. History length does not affect pricing.',
			},
			{
				displayName: 'Frequency',
				name: 'freq',
				type: 'string',
				default: '',
				placeholder: 'D',
				description:
					'Pandas-style frequency such as 5min, H, D, W or M. Improves routing and seasonal handling. Used for "Values From a Field"; with raw JSON set freq per series.',
			},
			{
				displayName: 'Top K',
				name: 'topK',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 16, numberPrecision: 0 },
				default: 4,
				description: 'Cap on how many models take part in an ensemble. Only used in ensemble mode.',
			},
		],
	},

	// ------------------------------------------------------------- account: usage
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['account'], operation: ['getUsage'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: {
			show: { resource: ['account'], operation: ['getUsage'], returnAll: [false] },
		},
	},

	// ------------------------------------------------------------- feedback: send
	{
		displayName: 'Request ID',
		name: 'requestId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '={{ $json.meta.request_id }}',
		description:
			"The meta.request_id of one of your forecasts. Unknown, expired or other accounts' IDs return 404.",
		displayOptions: { show: { resource: ['feedback'], operation: ['send'] } },
	},
	{
		displayName: 'Actuals Input',
		name: 'actualsInput',
		type: 'options',
		displayOptions: { show: { resource: ['feedback'], operation: ['send'] } },
		options: [
			{
				name: 'Values From a Field',
				value: 'field',
				description: 'One realized path, read from a field of the input item',
			},
			{
				name: 'Raw JSON',
				value: 'json',
				description: 'One realized path per series, as a JSON array of arrays',
			},
		],
		default: 'field',
	},
	{
		displayName: 'Actuals Field',
		name: 'actualsField',
		type: 'string',
		required: true,
		default: 'actuals',
		description:
			'Name of the input field (dot notation allowed) holding the values that actually happened: an array of numbers or a comma-separated string',
		displayOptions: {
			show: { resource: ['feedback'], operation: ['send'], actualsInput: ['field'] },
		},
	},
	{
		displayName: 'Actuals (JSON)',
		name: 'actualsJson',
		type: 'json',
		required: true,
		default: '[[101.2, 102.0, 99.7]]',
		description: 'One realized path per forecast series, in the same order as the request',
		displayOptions: {
			show: { resource: ['feedback'], operation: ['send'], actualsInput: ['json'] },
		},
	},
];
