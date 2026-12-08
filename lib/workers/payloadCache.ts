/**
 * Recently fetched dataset payloads, before any location filter, newest last.
 *
 * Moving between locations asks for the same national payloads again with a
 * new filter. Keeping the parsed payloads skips refetching and reparsing them,
 * so a move only refilters. Entries are weighed by the length of their JSON
 * text, a rough guide to their size in memory, and the oldest go first once
 * the total passes the budget. Filtering and decoding copy rather than change
 * a payload, so an entry can be reused as it is.
 */
export class PayloadCache {
	private readonly entries = new Map<
		string,
		{ value: unknown; size: number }
	>();
	private total = 0;

	constructor(private readonly budget: number) {}

	get(key: string): unknown {
		const entry = this.entries.get(key);
		if (!entry) return undefined;
		// Reinsert, so the entry counts as the most recently used.
		this.entries.delete(key);
		this.entries.set(key, entry);
		return entry.value;
	}

	set(key: string, value: unknown, size: number): void {
		const known = this.entries.get(key);
		if (known) {
			this.entries.delete(key);
			this.total -= known.size;
		}
		if (size > this.budget) return;
		this.entries.set(key, { value, size });
		this.total += size;
		for (const [oldest, entry] of this.entries) {
			if (this.total <= this.budget) break;
			this.entries.delete(oldest);
			this.total -= entry.size;
		}
	}
}
