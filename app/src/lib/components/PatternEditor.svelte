<script lang="ts">
	import type { DayPart, Pattern } from '@fhp/rules';

	let { name, value = $bindable(), label = 'Pattern', homeOption = false }: { name: string; value: Pattern; label?: string; homeOption?: boolean } = $props();

	const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const PARTS: { v: DayPart; t: string }[] = [
		{ v: 'full', t: 'Full' },
		{ v: 'am', t: 'AM' },
		{ v: 'pm', t: 'PM' },
		{ v: 'off', t: 'Off' }
	];
	const FIVE: DayPart[] = ['full', 'full', 'full', 'full', 'full', 'off', 'off'];

	// The form posts the pattern as JSON.
	// Home flags only for worked days; dropped entirely when none are set.
	const home = $derived(value.weeks.map((w, wi) => w.map((d, di) => d !== 'off' && !!value.home?.[wi]?.[di])));
	const json = $derived(JSON.stringify({ anchor: value.anchor, weeks: value.weeks, ...(homeOption && home.some((w) => w.some(Boolean)) ? { home } : {}) }));
	function setHome(wi: number, di: number, on: boolean) {
		const h = value.weeks.map((w, i) => w.map((_, j) => !!value.home?.[i]?.[j]));
		h[wi]![di] = on;
		value.home = h;
	}
	const perWeek = $derived(
		value.weeks.reduce((s, w) => s + w.reduce((t, d) => t + (d === 'full' ? 1 : d === 'off' ? 0 : 0.5), 0), 0) / Math.max(1, value.weeks.length)
	);

	function preset(kind: 'five' | 'nine' | 'four') {
		value.home = undefined;
		if (kind === 'five') value.weeks = [[...FIVE]];
		if (kind === 'four') value.weeks = [['full', 'full', 'full', 'full', 'off', 'off', 'off']];
		if (kind === 'nine') value.weeks = [[...FIVE], ['full', 'full', 'full', 'full', 'off', 'off', 'off']];
	}
</script>

<fieldset class="pattern">
	<legend>{label}</legend>
	<input type="hidden" {name} value={json} />
	<table>
		<thead>
			<tr>
				<th></th>
				{#each DAYS as d (d)}<th>{d}</th>{/each}
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each value.weeks as week, wi (wi)}
				<tr>
					<th>Week {wi + 1}</th>
					{#each week as _, di (di)}
						<td>
							<select bind:value={value.weeks[wi]![di]} aria-label={`Week ${wi + 1} ${DAYS[di]}`} class={value.weeks[wi]![di]}>
								{#each PARTS as p (p.v)}<option value={p.v}>{p.t}</option>{/each}
							</select>
							{#if homeOption && value.weeks[wi]![di] !== 'off'}
								<label class="home"><input type="checkbox" checked={home[wi]![di]} onchange={(e) => setHome(wi, di, e.currentTarget.checked)} /> Home</label>
							{/if}
						</td>
					{/each}
					<td>
						{#if value.weeks.length > 1}
							<button type="button" class="link" onclick={() => value.weeks.splice(wi, 1)}>Remove</button>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<div class="row" style="margin-top: 0.5rem">
		<button type="button" class="secondary" onclick={() => value.weeks.push([...FIVE])}>Add a week to the cycle</button>
		<span class="small muted">Presets:</span>
		<button type="button" class="link" onclick={() => preset('five')}>Mon to Fri</button>
		<button type="button" class="link" onclick={() => preset('four')}>Mon to Thu</button>
		<button type="button" class="link" onclick={() => preset('nine')}>9-day fortnight</button>
	</div>
	{#if value.weeks.length > 1}
		<div class="field" style="margin-top: 0.6rem">
			<label for={`${name}-anchor`}>Week 1 of the cycle includes</label>
			<input id={`${name}-anchor`} type="date" bind:value={value.anchor} />
		</div>
	{/if}
	<p class="small muted">Average {perWeek} days a week.{#if homeOption}{' '}Tick Home for days usually worked from home.{/if}</p>
</fieldset>

<style>
	fieldset { border: 1px solid var(--line); border-radius: 6px; padding: 0.5rem 0.8rem; margin: 0 0 0.8rem; }
	legend { font-size: 0.85rem; color: var(--muted); }
	table { width: auto; }
	td, th { border: none; padding: 0.15rem 0.2rem; }
	select.off { background: #eceff1; color: var(--muted); }
	select.am, select.pm { background: #fff4e0; }
	label.home { display: block; font-size: 0.75rem; color: var(--muted); white-space: nowrap; }
	td { vertical-align: top; }
</style>
