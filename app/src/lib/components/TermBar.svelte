<script lang="ts">
	import {
		academicYearOf,
		addDays,
		diffDays,
		draftFrom,
		freeRange,
		handleRange,
		isValidDate,
		moveHandle,
		withHalfTerm,
		type Closure,
		type Term,
		type TermDraft,
		type TermHandle
	} from '@fhp/rules';
	import { fmtDate } from '../format.ts';

	let {
		terms,
		closures = [],
		editingId = null,
		today,
		start = $bindable(''),
		end = $bindable(''),
		halfStart = $bindable(''),
		halfEnd = $bindable('')
	}: {
		terms: Term[];
		closures?: Closure[];
		editingId?: string | null;
		today: string;
		start?: string;
		end?: string;
		halfStart?: string;
		halfEnd?: string;
	} = $props();

	const MONTHS = ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
	const HANDLE_LABEL: Record<TermHandle, string> = { start: 'First day of term', end: 'Last day of term', halfStart: 'First day of half term', halfEnd: 'Last day of half term' };

	// Which school year the bar shows: the draft's, else the one after the last term entered, else this one.
	// svelte-ignore state_referenced_locally
	let year = $state(
		isValidDate(start)
			? academicYearOf(start)
			: terms.length
				? academicYearOf(addDays(terms.map((t) => t.end).sort().pop()!, 1))
				: academicYearOf(today)
	);
	$effect(() => {
		if (isValidDate(start)) year = academicYearOf(start);
	});
	const range = $derived({ start: `${year}-09-01`, end: `${year + 1}-08-31` });
	const days = $derived(diffDays(range.start, range.end) + 1);
	const others = $derived(terms.filter((t) => t.id !== editingId));
	const pct = (d: string) => (diffDays(range.start, d) / days) * 100;
	const width = (a: string, b: string) => ((diffDays(a, b) + 1) / days) * 100;
	const inYear = (a: string, b: string) => a <= range.end && b >= range.start;
	const clipA = (d: string) => (d < range.start ? range.start : d);
	const clipB = (d: string) => (d > range.end ? range.end : d);

	const draft = $derived<TermDraft | null>(
		isValidDate(start) && isValidDate(end) && start <= end
			? { start, end, halfStart: isValidDate(halfStart) ? halfStart : null, halfEnd: isValidDate(halfEnd) ? halfEnd : null }
			: null
	);
	const free = $derived(draft ? freeRange(others, draft.start, { start: `${academicYearOf(draft.start)}-09-01`, end: `${academicYearOf(draft.start) + 1}-08-31` }) : null);

	function apply(d: TermDraft) {
		start = d.start;
		end = d.end;
		halfStart = d.halfStart ?? '';
		halfEnd = d.halfEnd ?? '';
	}

	let bar: HTMLDivElement | undefined = $state();
	function dateAt(clientX: number): string {
		const r = bar!.getBoundingClientRect();
		const i = Math.min(days - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * days)));
		return addDays(range.start, i);
	}

	// Clicking an empty part of the bar starts a new draft there.
	function clickBar(e: MouseEvent) {
		if (dragging || (e.target as HTMLElement).closest('.handle, a')) return;
		const d = dateAt(e.clientX);
		const f = freeRange(others, d, range);
		if (!f) return;
		const nd = draftFrom(d, f);
		if (nd) apply(nd);
	}

	let dragging = $state<TermHandle | null>(null);
	function grab(h: TermHandle, e: PointerEvent) {
		e.preventDefault();
		e.stopPropagation();
		dragging = h;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function drag(h: TermHandle, e: PointerEvent) {
		if (dragging !== h || !draft || !free) return;
		apply(moveHandle(draft, h, dateAt(e.clientX), free));
	}
	function drop(e: PointerEvent) {
		(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
		// Let the click that follows the drop pass without starting a new draft.
		setTimeout(() => (dragging = null), 0);
	}

	function key(h: TermHandle, e: KeyboardEvent) {
		if (!draft || !free) return;
		const cur = draft[h];
		if (!cur) return;
		const step = e.shiftKey ? 7 : 1;
		let to: string | null = null;
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to = addDays(cur, step);
		if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to = addDays(cur, -step);
		if (e.key === 'Home') to = handleRange(draft, h, free).lo;
		if (e.key === 'End') to = handleRange(draft, h, free).hi;
		if (!to) return;
		e.preventDefault();
		apply(moveHandle(draft, h, to, free));
	}

	const handles = $derived(
		draft ? (['start', 'halfStart', 'halfEnd', 'end'] as TermHandle[]).filter((h) => draft[h]).map((h) => ({ h, date: draft[h]!, edge: h === 'start' || h === 'halfStart' ? 'left' : 'right' })) : []
	);
	const months = $derived(MONTHS.map((m, i) => ({ m, at: pct(`${i < 4 ? year : year + 1}-${String(((i + 8) % 12) + 1).padStart(2, '0')}-01`) })));
</script>

<div class="termbar">
	<div class="row nav">
		<button type="button" class="link" onclick={() => year--}>&lt; {year - 1}/{String(year).slice(2)}</button>
		<strong>School year {year}/{String(year + 1).slice(2)}</strong>
		<button type="button" class="link" onclick={() => year++}>{year + 1}/{String(year + 2).slice(2)} &gt;</button>
	</div>
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="bar" bind:this={bar} onclick={clickBar}>
		{#each months as m (m.m)}<span class="month" style:left={`${m.at}%`}></span>{/each}
		{#each others.filter((t) => inYear(t.start, t.end)) as t (t.id)}
			<a class="term" href={`?term=${t.id}#terms`} title={`${t.title}: ${fmtDate(t.start)} to ${fmtDate(t.end)}. Click to edit.`} style:left={`${pct(clipA(t.start))}%`} style:width={`${width(clipA(t.start), clipB(t.end))}%`}>
				<span class="tname">{t.title}</span>
			</a>
			{#if t.halfTermStart && t.halfTermEnd}
				<span class="half" style:left={`${pct(t.halfTermStart)}%`} style:width={`${width(t.halfTermStart, t.halfTermEnd)}%`}></span>
			{/if}
		{/each}
		{#each closures.filter((c) => !c.fromTerm && inYear(c.start, c.end)) as c (c.id)}
			<span class="closure" title={`${c.title}: ${fmtDate(c.start)}`} style:left={`${pct(clipA(c.start))}%`} style:width={`${width(clipA(c.start), clipB(c.end))}%`}></span>
		{/each}
		{#if draft && inYear(draft.start, draft.end)}
			<span class="draft" style:left={`${pct(clipA(draft.start))}%`} style:width={`${width(clipA(draft.start), clipB(draft.end))}%`}></span>
			{#if draft.halfStart && draft.halfEnd}
				<span class="draft-half" style:left={`${pct(draft.halfStart)}%`} style:width={`${width(draft.halfStart, draft.halfEnd)}%`}></span>
			{/if}
			{#each handles as hd (hd.h)}
				<span
					class="handle {hd.edge}"
					class:half-handle={hd.h === 'halfStart' || hd.h === 'halfEnd'}
					style:left={`${hd.edge === 'left' ? pct(hd.date) : pct(hd.date) + width(hd.date, hd.date)}%`}
					role="slider"
					tabindex="0"
					aria-label={HANDLE_LABEL[hd.h]}
					aria-valuemin={0}
					aria-valuemax={days - 1}
					aria-valuenow={diffDays(range.start, hd.date)}
					aria-valuetext={fmtDate(hd.date)}
					title={`${HANDLE_LABEL[hd.h]}: ${fmtDate(hd.date)}`}
					onpointerdown={(e) => grab(hd.h, e)}
					onpointermove={(e) => drag(hd.h, e)}
					onpointerup={drop}
					onkeydown={(e) => key(hd.h, e)}
				></span>
			{/each}
		{/if}
	</div>
	<div class="labels">{#each months as m (m.m)}<span style:left={`${m.at}%`}>{m.m}</span>{/each}</div>
	<div class="row info">
		{#if draft}
			<span class="small">
				<strong>{fmtDate(draft.start)} to {fmtDate(draft.end)}</strong>{#if draft.halfStart && draft.halfEnd}, half term {fmtDate(draft.halfStart)} to {fmtDate(draft.halfEnd)}{/if}
			</span>
			{#if draft.halfStart}
				<button type="button" class="link" onclick={() => apply({ ...draft, halfStart: null, halfEnd: null })}>Remove half term</button>
			{:else}
				<button type="button" class="link" onclick={() => apply(withHalfTerm(draft))}>Add half term</button>
			{/if}
		{:else}
			<span class="small muted">Click an empty part of the bar to start a term there, then drag its ends.</span>
		{/if}
	</div>
	<p class="small muted">
		Drag the handles to set the term's last day and its half term; each lands on a weekday and stops at the next term. With the keyboard, Tab to a handle and use the arrow keys
		(Shift for a week, Home and End for as far as it can go). Click a saved term to edit it.
	</p>
</div>

<style>
	.termbar { margin: 0.4rem 0 0.8rem; }
	.nav { gap: 1rem; align-items: baseline; margin-bottom: 0.3rem; }
	.bar { position: relative; height: 2.6rem; background: #f6f8f8; border: 1px solid var(--line); border-radius: 4px; cursor: crosshair; user-select: none; touch-action: none; }
	.month { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--line); }
	.term { position: absolute; top: 0.35rem; bottom: 0.35rem; background: #9cc3c0; border-radius: 3px; overflow: hidden; text-decoration: none; color: #123; cursor: pointer; }
	.tname { font-size: 0.7rem; padding: 0 0.25rem; white-space: nowrap; }
	.half { position: absolute; top: 0.35rem; bottom: 0.35rem; background: #f6f8f8; pointer-events: none; }
	.closure { position: absolute; bottom: 0.1rem; height: 0.25rem; background: #d08a2e; pointer-events: none; min-width: 2px; }
	.draft { position: absolute; top: 0.2rem; bottom: 0.2rem; background: var(--accent, #2a6f6b); opacity: 0.85; border-radius: 3px; pointer-events: none; }
	.draft-half { position: absolute; top: 0.2rem; bottom: 0.2rem; background: #f6f8f8; opacity: 0.95; pointer-events: none; }
	.handle { position: absolute; top: -0.15rem; bottom: -0.15rem; width: 10px; margin-left: -5px; background: #fff; border: 2px solid var(--accent, #2a6f6b); border-radius: 3px; cursor: ew-resize; touch-action: none; }
	.handle.half-handle { border-style: dashed; }
	.handle:focus-visible { outline: 3px solid #e0a526; outline-offset: 1px; }
	.labels { position: relative; height: 1rem; font-size: 0.7rem; color: var(--muted); }
	.labels span { position: absolute; padding-left: 2px; }
	.info { gap: 1rem; margin-top: 0.3rem; min-height: 1.4rem; }
</style>
