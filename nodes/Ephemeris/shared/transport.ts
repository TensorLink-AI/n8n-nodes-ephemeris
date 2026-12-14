import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export const BASE_URL = 'https://ephemeris.cascade.industries/api/v1';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

interface FullResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

function asObject(value: unknown): IDataObject {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as IDataObject)
		: {};
}

function header(headers: IDataObject, name: string): string | undefined {
	const value = headers?.[name] ?? headers?.[name.toLowerCase()];
	if (Array.isArray(value)) return String(value[0]);
	return value === undefined || value === null ? undefined : String(value);
}

/**
 * Turn a non-2xx Ephemeris response into a NodeApiError with an actionable message.
 * Error bodies are `{ "error": "..." }`; a 402 also carries balance_mc, required_mc and topup_url.
 */
export function buildApiError(
	context: Context,
	response: FullResponse,
	itemIndex?: number,
): NodeApiError {
	const { statusCode } = response;
	const body = asObject(response.body);
	const apiMessage = typeof body.error === 'string' ? body.error : undefined;
	const retryAfter = header(response.headers, 'retry-after');
	const options = { httpCode: String(statusCode), itemIndex };

	let message: string;
	let description: string;

	switch (statusCode) {
		case 401:
			message = 'Ephemeris rejected the API key (401)';
			description =
				'The key is missing, invalid or revoked. Create a new key in the Ephemeris dashboard and update the credential.';
			break;
		case 402: {
			const parts: string[] = [];
			if (body.balance_mc !== undefined) parts.push(`Balance: ${String(body.balance_mc)} mc.`);
			if (body.required_mc !== undefined) parts.push(`Required: ${String(body.required_mc)} mc.`);
			const topup = typeof body.topup_url === 'string' ? body.topup_url : undefined;
			parts.push(
				topup
					? `Top up your credits at ${topup}, then run the node again.`
					: 'Top up your credits in the Ephemeris dashboard, then run the node again.',
			);
			message = 'Insufficient Ephemeris credits (402)';
			description = `No work was done and nothing was charged. ${parts.join(' ')}`;
			break;
		}
		case 429:
			message = `Ephemeris rate limit reached (429)${retryAfter ? `: retry after ${retryAfter} s` : ''}`;
			description =
				'Forecasts are limited to 10 tokens per minute with a burst of 20; a forecast spends 1 token and an ensemble up to 4. ' +
				(retryAfter ? `The service asks you to wait ${retryAfter} seconds (Retry-After). ` : '') +
				'Batch up to 64 series into one call, or add a Wait node between runs.';
			break;
		case 409:
			message = 'Ephemeris idempotency conflict (409)';
			description =
				apiMessage ??
				'The idempotency key is still in progress, or was reused with a different request body.';
			break;
		case 400:
			message = `Ephemeris rejected the request (400): ${apiMessage ?? 'invalid request'}`;
			description = 'Check the series, horizon, mode, model and quantiles.';
			break;
		case 503:
			message = 'Ephemeris is temporarily unavailable (503)';
			description = `${apiMessage ?? 'Retry shortly.'}${retryAfter ? ` Retry after ${retryAfter} s.` : ''}`;
			break;
		default:
			message = apiMessage ?? `Ephemeris request failed (${statusCode})`;
			description = apiMessage ? '' : 'Unexpected response from the Ephemeris API.';
	}

	return new NodeApiError(context.getNode(), body as JsonObject, {
		...options,
		message,
		description,
	});
}

export async function ephemerisRequest(
	context: Context,
	method: IHttpRequestMethods,
	endpoint: string,
	options: { body?: IDataObject; qs?: IDataObject; headers?: IDataObject; itemIndex?: number } = {},
): Promise<unknown> {
	const response = (await context.helpers.httpRequestWithAuthentication.call(
		context,
		'ephemerisApi',
		{
			method,
			url: `${BASE_URL}${endpoint}`,
			headers: options.headers,
			qs: options.qs,
			body: options.body,
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		},
	)) as FullResponse;

	if (response.statusCode < 200 || response.statusCode >= 300) {
		throw buildApiError(context, response, options.itemIndex);
	}
	return response.body;
}
