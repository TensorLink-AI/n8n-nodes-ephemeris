import { randomUUID } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { ephemerisRequest } from './shared/transport';
import {
	checkIdempotencyKey,
	getByPath,
	parseJsonValue,
	parseNumberList,
	parseQuantiles,
	simplifyForecast,
} from './shared/utils';
import { ephemerisProperties } from './descriptions';

export class Ephemeris implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Ephemeris',
		name: 'ephemeris',
		icon: { light: 'file:ephemeris.svg', dark: 'file:ephemeris.dark.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Probabilistic time-series forecasts from the Ephemeris API',
		defaults: {
			name: 'Ephemeris',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'ephemerisApi',
				required: true,
			},
		],
		properties: ephemerisProperties,
	};

	methods = {
		loadOptions: {
			async getModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const models = (await ephemerisRequest(this, 'GET', '/models')) as Array<{
					name: string;
				}>;
				return models.map((model) => ({ name: model.name, value: model.name }));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const pairedItem = { item: i };

				if (resource === 'forecast' && operation === 'create') {
					const body = buildForecastBody(this, i, items[i].json);
					const suppliedKey = (this.getNodeParameter('idempotencyKey', i, '') as string).trim();
					const idempotencyKey = suppliedKey || `n8n-${randomUUID()}`;
					checkIdempotencyKey(this.getNode(), idempotencyKey);

					const response = (await ephemerisRequest(this, 'POST', '/forecast', {
						body,
						headers: { 'Idempotency-Key': idempotencyKey },
						itemIndex: i,
					})) as IDataObject;

					if (this.getNodeParameter('simplify', i, false) as boolean) {
						for (const json of simplifyForecast(response)) {
							returnData.push({ json, pairedItem });
						}
					} else {
						returnData.push({ json: response, pairedItem });
					}
				} else if (resource === 'model' && operation === 'list') {
					const models = (await ephemerisRequest(this, 'GET', '/models', {
						itemIndex: i,
					})) as IDataObject[];
					for (const model of models) returnData.push({ json: model, pairedItem });
				} else if (resource === 'account' && operation === 'getBalance') {
					const balance = (await ephemerisRequest(this, 'GET', '/balance', {
						itemIndex: i,
					})) as IDataObject;
					returnData.push({ json: balance, pairedItem });
				} else if (resource === 'account' && operation === 'getUsage') {
					const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
					const limit = returnAll ? Infinity : (this.getNodeParameter('limit', i, 50) as number);
					let offset = 0;
					let collected = 0;
					for (;;) {
						const page = (await ephemerisRequest(this, 'GET', '/usage', {
							qs: { limit: Math.min(200, limit - collected), offset },
							itemIndex: i,
						})) as {
							data?: IDataObject[];
							pagination?: { has_more?: boolean; next_offset?: number };
						};
						for (const row of page.data ?? []) {
							returnData.push({ json: row, pairedItem });
							collected++;
						}
						const next = page.pagination;
						if (!next?.has_more || typeof next.next_offset !== 'number' || collected >= limit)
							break;
						offset = next.next_offset;
					}
				} else if (resource === 'feedback' && operation === 'send') {
					const requestId = (this.getNodeParameter('requestId', i) as string).trim();
					const result = await ephemerisRequest(this, 'POST', '/feedback', {
						body: { request_id: requestId, actuals: buildActuals(this, i, items[i].json) },
						itemIndex: i,
					});
					returnData.push({
						json: (result && typeof result === 'object' ? result : { ok: true }) as IDataObject,
						pairedItem,
					});
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unknown operation "${operation}" for resource "${resource}"`,
						{ itemIndex: i },
					);
				}
			} catch (error) {
				if (this.continueOnFail()) {
					const e = error as { message: string; description?: string; httpCode?: string };
					returnData.push({
						json: {
							error: e.message,
							...(e.description ? { description: e.description } : {}),
							...(e.httpCode ? { httpCode: e.httpCode } : {}),
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, {
						message: error.message,
						description: error.description ?? undefined,
						httpCode: error.httpCode ?? undefined,
						itemIndex: i,
					});
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function buildForecastBody(ctx: IExecuteFunctions, i: number, json: IDataObject): IDataObject {
	const options = ctx.getNodeParameter('options', i, {}) as IDataObject;
	const inputMode = ctx.getNodeParameter('seriesInput', i) as string;

	let series: unknown[];
	if (inputMode === 'field') {
		const fieldName = (ctx.getNodeParameter('valuesField', i) as string).trim();
		const raw = getByPath(json, fieldName);
		if (raw === undefined || raw === null) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Field "${fieldName}" was not found on the input item`,
			);
		}
		const entry: IDataObject = {
			values: parseNumberList(ctx.getNode(), raw, `Field "${fieldName}"`),
		};
		if (options.freq) entry.freq = options.freq as string;
		series = [entry];
	} else {
		let parsed = parseJsonValue(
			ctx.getNode(),
			ctx.getNodeParameter('seriesJson', i),
			'Series JSON',
		);
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			parsed = (parsed as IDataObject).series;
		}
		if (!Array.isArray(parsed)) {
			throw new NodeOperationError(
				ctx.getNode(),
				'Series JSON must be an array of series objects, or an object with a "series" array',
			);
		}
		series = parsed;
	}
	if (series.length < 1 || series.length > 64) {
		throw new NodeOperationError(
			ctx.getNode(),
			`A request takes 1 to 64 series, got ${series.length}`,
		);
	}

	const horizon = ctx.getNodeParameter('horizon', i) as number;
	const mode = ctx.getNodeParameter('mode', i) as string;
	const body: IDataObject = { mode, series: series as IDataObject[], horizon };

	if (mode === 'explicit') {
		const model = (ctx.getNodeParameter('model', i, '') as string).trim();
		if (!model) throw new NodeOperationError(ctx.getNode(), 'Choose a model for explicit mode');
		body.model = model;
	}

	const quantiles = parseQuantiles(
		ctx.getNode(),
		ctx.getNodeParameter('quantiles', i, '') as string,
	);
	if (quantiles.length > 0) {
		body.quantiles = quantiles;
		if (ctx.getNodeParameter('simplify', i, false) && !quantiles.includes(0.5)) {
			throw new NodeOperationError(
				ctx.getNode(),
				'Simplify needs the 0.5 quantile: add 0.5 to Quantiles or turn Simplify off',
			);
		}
	}

	if (options.contextLen) body.context_len = options.contextLen as number;
	if (mode === 'ensemble') {
		if (options.combine) body.combine = options.combine as string;
		if (options.topK) body.top_k = options.topK as number;
	}
	return body;
}

function buildActuals(ctx: IExecuteFunctions, i: number, json: IDataObject): unknown[] {
	const mode = ctx.getNodeParameter('actualsInput', i) as string;
	if (mode === 'field') {
		const fieldName = (ctx.getNodeParameter('actualsField', i) as string).trim();
		const raw = getByPath(json, fieldName);
		if (raw === undefined || raw === null) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Field "${fieldName}" was not found on the input item`,
			);
		}
		return [parseNumberList(ctx.getNode(), raw, `Field "${fieldName}"`)];
	}
	const parsed = parseJsonValue(
		ctx.getNode(),
		ctx.getNodeParameter('actualsJson', i),
		'Actuals JSON',
	);
	if (!Array.isArray(parsed) || parsed.length === 0) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Actuals JSON must be a non-empty array: one realized path per series, in order',
		);
	}
	return parsed;
}
