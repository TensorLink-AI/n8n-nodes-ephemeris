import type { IDataObject, INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

/** Read a value from an item using a dot path such as `data.values`. */
export function getByPath(source: IDataObject, path: string): unknown {
	let current: unknown = source;
	for (const key of path.split('.')) {
		if (current === null || typeof current !== 'object') return undefined;
		current = (current as IDataObject)[key];
	}
	return current;
}

function toNumber(node: INode, value: unknown, where: string): number {
	const n = typeof value === 'number' ? value : Number(String(value).trim());
	if (typeof value === 'string' && value.trim() === '') {
		throw new NodeOperationError(node, `${where} contains an empty value`);
	}
	if (!Number.isFinite(n)) {
		throw new NodeOperationError(
			node,
			`${where} contains a value that is not a number: ${JSON.stringify(value)}`,
		);
	}
	return n;
}

/** Accepts an array of numbers (or numeric strings), a JSON array string, or a comma-separated string. */
export function parseNumberList(node: INode, value: unknown, where: string): number[] {
	let list: unknown[];
	if (Array.isArray(value)) {
		list = value;
	} else if (typeof value === 'string') {
		const text = value.trim();
		if (text.startsWith('[')) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				throw new NodeOperationError(node, `${where} is not valid JSON`);
			}
			if (!Array.isArray(parsed))
				throw new NodeOperationError(node, `${where} is not a JSON array`);
			list = parsed;
		} else {
			list = text
				.split(',')
				.filter((part, index, all) => !(part.trim() === '' && index === all.length - 1));
		}
	} else {
		throw new NodeOperationError(
			node,
			`${where} must be an array of numbers or a comma-separated string`,
		);
	}
	if (list.length === 0) throw new NodeOperationError(node, `${where} is empty`);
	return list.map((entry) => toNumber(node, entry, where));
}

export function parseJsonValue(node: INode, value: unknown, where: string): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		throw new NodeOperationError(node, `${where} is not valid JSON`);
	}
}

export function parseQuantiles(node: INode, text: string): number[] {
	const parts = text
		.split(',')
		.map((part) => part.trim())
		.filter((part) => part !== '');
	if (parts.length === 0) return [];
	if (parts.length > 21)
		throw new NodeOperationError(node, 'At most 21 quantile levels are allowed');
	return parts.map((part) => {
		const q = Number(part);
		if (!Number.isFinite(q) || q <= 0 || q >= 1) {
			throw new NodeOperationError(
				node,
				`Quantile levels must be strictly between 0 and 1, got "${part}"`,
			);
		}
		return q;
	});
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

export function checkIdempotencyKey(node: INode, key: string): void {
	if (!IDEMPOTENCY_KEY.test(key)) {
		throw new NodeOperationError(
			node,
			'Idempotency key must be 8 to 128 characters: letters, digits, dot, underscore, colon or hyphen',
		);
	}
}

interface ForecastEntry {
	quantiles?: Record<string, unknown>;
}

interface ForecastResponse {
	forecasts?: ForecastEntry[];
	meta?: {
		request_id?: string;
		models_used?: string[];
		billing?: { settled_mc?: string; balance_mc?: string };
	};
}

/**
 * One item per input series: median, low and high arrays plus billing.
 * Median is the 0.5 level. The band is 0.1 and 0.9 when both are present,
 * otherwise the lowest and highest levels returned.
 * The arrays are marginal quantiles per step; do not sum them into a range.
 */
export function simplifyForecast(response: ForecastResponse): IDataObject[] {
	const billing = response.meta?.billing ?? {};
	return (response.forecasts ?? []).map((forecast, seriesIndex) => {
		const quantiles = forecast.quantiles ?? {};
		const levels = Object.keys(quantiles)
			.map((key) => ({ key, level: Number(key) }))
			.filter((entry) => Number.isFinite(entry.level))
			.sort((a, b) => a.level - b.level);
		const median = levels.find((entry) => entry.level === 0.5);
		const below = levels.filter((entry) => entry.level < 0.5);
		const above = levels.filter((entry) => entry.level > 0.5);
		const low = below.find((e) => e.level === 0.1) ?? below[0];
		const high = above.find((e) => e.level === 0.9) ?? above[above.length - 1];
		return {
			series_index: seriesIndex,
			median: median ? (quantiles[median.key] as unknown as number[]) : null,
			low: low ? (quantiles[low.key] as unknown as number[]) : null,
			high: high ? (quantiles[high.key] as unknown as number[]) : null,
			low_quantile: low ? low.key : null,
			high_quantile: high ? high.key : null,
			settled_mc: billing.settled_mc ?? null,
			balance_mc: billing.balance_mc ?? null,
			models_used: response.meta?.models_used ?? [],
			request_id: response.meta?.request_id ?? null,
		};
	});
}
