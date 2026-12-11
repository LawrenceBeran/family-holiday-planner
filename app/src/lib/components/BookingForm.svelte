<script lang="ts">
	import type { Booking } from '@fhp/rules';
	import { addDays, dayOfWeek, isValidDate, mondayOf } from '@fhp/rules';
	import { STATUS_LABEL, TYPE_LABEL } from '../format.ts';

	let {
		adults,
		children,
		booking = null,
		prefill = { start: '', end: '', personId: '' },
		back = ''
	}: {
		adults: { id: string; name: string }[];
		children: { id: string; name: string }[];
		booking?: Booking | null;
		prefill?: { start: string; end: string; personId: string };
		back?: string;
	} = $props();

	// svelte-ignore state_referenced_locally
	const b = booking;
	// svelte-ignore state_referenced_locally
	const p = prefill;
	let type = $state(b?.type ?? 'annual');
	let start = $state(b?.start ?? p.start);
	let end = $state(b?.end ?? p.end);
	// svelte-ignore state_referenced_locally
	let personId = $state(b?.personId ?? (p.personId || adults[0]?.id) ?? '');

	const notWholeWeeks = $derived(type === 'parental' && isValidDate(start) && isValidDate(end || start) && (dayOfWeek(start) !== 0 || dayOfWeek(end || start) < 4));

	function snapToWeeks() {
		start = mondayOf(start);
		end = addDays(mondayOf(end && end >= start ? end : start), 4);
	}
</script>

<form method="POST" action="/bookings?/save">
	<input type="hidden" name="id" value={b?.id ?? ''} />
	<input type="hidden" name="back" value={back} />
	<div class="row">
		<div class="field">
			<label for="personId">Who</label>
			<select id="personId" name="personId" bind:value={personId}>{#each adults as a (a.id)}<option value={a.id}>{a.name}</option>{/each}</select>
		</div>
		{#if !b && adults.length > 1}
			<div class="field">
				<span class="label">Also book for</span>
				<div class="row checks">
					{#each adults.filter((a) => a.id !== personId) as a (a.id)}
						<label class="check"><input type="checkbox" name="alsoFor" value={a.id} /> {a.name}</label>
					{/each}
				</div>
			</div>
		{/if}
		<div class="field">
			<label for="type">Type</label>
			<select id="type" name="type" bind:value={type}>{#each Object.entries(TYPE_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
		</div>
		{#if type === 'parental'}
			<div class="field">
				<label for="childId">For</label>
				<select id="childId" name="childId" value={b?.childId ?? children[0]?.id}>{#each children as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
			</div>
		{/if}
	</div>
	<div class="row">
		<div class="field"><label for="start">From</label><input id="start" name="start" type="date" bind:value={start} required /></div>
		<div class="field">
			<label for="startHalf">Starting</label>
			<select id="startHalf" name="startHalf" value={b?.startHalf ?? 'am'}><option value="am">Morning</option><option value="pm">Afternoon</option></select>
		</div>
		<div class="field"><label for="end">To</label><input id="end" name="end" type="date" bind:value={end} min={start} /></div>
		<div class="field">
			<label for="endHalf">Ending</label>
			<select id="endHalf" name="endHalf" value={b?.endHalf ?? 'pm'}><option value="pm">End of day</option><option value="am">Lunchtime</option></select>
		</div>
	</div>
	{#if notWholeWeeks}
		<p class="msg error small">
			Parental leave is normally whole Monday-to-Friday weeks. <button type="button" class="link" onclick={snapToWeeks}>Snap to whole weeks</button>
		</p>
	{/if}
	<div class="row">
		<div class="field">
			<label for="status">Status</label>
			<select id="status" name="status" value={b?.status ?? 'planned'}>{#each Object.entries(STATUS_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
		</div>
		<div class="field" style="flex: 1"><label for="notes">Notes</label><input id="notes" name="notes" type="text" value={b?.notes ?? ''} style="width: 100%" /></div>
	</div>
	<button>{b ? 'Save changes' : 'Book'}</button>
	{#if b}<a class="button secondary" href="/bookings">Cancel</a>{/if}
</form>

<style>
	.label { display: block; font-size: 0.85rem; color: var(--muted); margin-bottom: 0.25rem; }
	.checks { gap: 0.8rem; align-items: center; min-height: 2.2rem; }
</style>
