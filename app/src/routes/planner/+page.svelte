<script lang="ts">
	import BookingForm from '#lib/components/BookingForm.svelte';
	import { EVENT_KIND_LABEL, STATUS_LABEL, TYPE_LABEL, fmtRange, monthName } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	let show = $state({ closures: true, leave: true, events: true, cover: true, parttime: false, changes: true });
	let hidden = $state<Record<string, boolean>>({});

	// Layout: one column per day of the month, or columns lined up by weekday (37 wide). Remembered in this browser.
	let align = $state<'date' | 'weekday'>('date');
	$effect(() => {
		const saved = localStorage.getItem('planner-align');
		if (saved === 'weekday' || saved === 'date') align = saved;
	});
	function setAlign(a: 'date' | 'weekday') {
		align = a;
		localStorage.setItem('planner-align', a);
	}
	const cols = $derived(align === 'weekday' ? 37 : 31);

	const names = $derived(Object.fromEntries([...data.adults, ...data.children].map((p) => [p.id, p.name])));
	const colours = $derived(Object.fromEntries([...data.adults, ...data.children].map((p) => [p.id, p.colour])));

	// Drag to select a range of days.
	let anchor = $state<string | null>(null);
	let hover = $state<string | null>(null);
	let dragging = $state(false);
	const selStart = $derived(anchor && hover ? (anchor < hover ? anchor : hover) : anchor);
	const selEnd = $derived(anchor && hover ? (anchor < hover ? hover : anchor) : anchor);
	const inSel = (d: string) => !!selStart && !!selEnd && d >= selStart && d <= selEnd;

	function down(d: string, e: MouseEvent) {
		e.preventDefault();
		anchor = d;
		hover = d;
		dragging = true;
	}
	function enter(d: string) {
		if (dragging) hover = d;
	}
	function up() {
		dragging = false;
	}
	function clear() {
		anchor = null;
		hover = null;
	}

	type Day = (typeof data.months)[number]['days'][number];
	function tip(d: Day): string {
		const lines = [d.date];
		if (d.bankHoliday) lines.push(`Bank holiday: ${d.bankHoliday}`);
		for (const c of d.children) lines.push(`${names[c.childId]}: ${c.reason}${c.part !== 'full' ? ` (${c.part.toUpperCase()})` : ''}`);
		for (const a of d.adults) lines.push(`${names[a.personId]}: ${TYPE_LABEL[a.type]}, ${STATUS_LABEL[a.status]}${a.part !== 'full' ? ` (${a.part.toUpperCase()})` : ''}`);
		for (const id of d.offAdults) lines.push(`${names[id]}: not working`);
		for (const c of d.changes) lines.push(`${names[c.personId]}: working ${c.place === 'home' ? 'from home' : 'in the office'}${c.part !== 'full' ? ` (${c.part.toUpperCase()})` : ''}`);
		for (const e of d.events) lines.push(`${EVENT_KIND_LABEL[e.kind]}: ${e.title}`);
		if (d.cover === 'gap') lines.push('Nobody home for a child out of school');
		if (d.cover === 'partial') lines.push('Partly covered');
		return lines.join('\n');
	}
</script>

<svelte:window onmouseup={up} />

<div class="head">
	<h1>Year planner</h1>
	<div class="row">
		<a class="button secondary" href={`?year=${data.year - 1}`}>{data.year - 1}</a>
		<strong class="yr">{data.year}</strong>
		<a class="button secondary" href={`?year=${data.year + 1}`}>{data.year + 1}</a>
	</div>
</div>

<section class="panel legend">
	<label class="check"><input type="checkbox" bind:checked={show.closures} /> School closures</label>
	<label class="check"><input type="checkbox" bind:checked={show.leave} /> Leave</label>
	<label class="check"><input type="checkbox" bind:checked={show.parttime} /> Non-working days</label>
	<label class="check"><input type="checkbox" bind:checked={show.events} /> Events</label>
	<label class="check"><input type="checkbox" bind:checked={show.changes} /> Day changes (H home, W at work)</label>
	<label class="check"><input type="checkbox" bind:checked={show.cover} /> Cover gaps</label>
	<span class="sep"></span>
	{#each [...data.adults, ...data.children] as p (p.id)}
		<label class="check"><input type="checkbox" checked={!hidden[p.id]} onchange={(e) => (hidden[p.id] = !e.currentTarget.checked)} /><span class="dot" style:background={p.colour}></span>{p.name}</label>
	{/each}
	<span class="sep"></span>
	<span class="small muted"><span class="key bh"></span> bank holiday <span class="key gap"></span> gap <span class="key partial"></span> partly covered; faded bars are planned, not yet approved</span>
</section>

<p class="small muted">Drag across days to book leave or add cover for them.</p>

<div class="row align">
	<span class="small muted">Layout:</span>
	<button type="button" class="link" class:on={align === 'date'} aria-pressed={align === 'date'} onclick={() => setAlign('date')}>Align by date</button>
	<button type="button" class="link" class:on={align === 'weekday'} aria-pressed={align === 'weekday'} onclick={() => setAlign('weekday')}>Align by weekday</button>
</div>

<div class="grid" role="grid" aria-label={`Year planner ${data.year}`} style:grid-template-columns={`2.6rem repeat(${cols}, minmax(${align === 'weekday' ? '1.6rem' : '1.9rem'}, 1fr))`}>
	<div class="mlabel"></div>
	{#if align === 'weekday'}
		{#each Array.from({ length: 37 }, (_, i) => i) as n (n)}<div class="dnum" class:wkend={n % 7 >= 5}>{DOW[n % 7]}</div>{/each}
	{:else}
		{#each Array.from({ length: 31 }, (_, i) => i + 1) as n (n)}<div class="dnum">{n}</div>{/each}
	{/if}
	{#each data.months as m (m.month)}
		{@const lead = align === 'weekday' ? (m.days[0]?.dow ?? 0) : 0}
		<div class="mlabel">{monthName(m.month).slice(0, 3)}</div>
		{#each Array.from({ length: lead }) as _, i (i)}<div class="cell blank"></div>{/each}
		{#each m.days as d (d.date)}
			<div
				class="cell"
				class:weekend={d.dow >= 5}
				class:bh={!!d.bankHoliday}
				class:today={d.date === data.today}
				class:sel={inSel(d.date)}
				class:gap={show.cover && d.cover === 'gap'}
				class:partial={show.cover && d.cover === 'partial'}
				title={tip(d)}
				role="gridcell"
				tabindex="-1"
				onmousedown={(e) => down(d.date, e)}
				onmouseenter={() => enter(d.date)}
			>
				<span class="dow">{align === 'weekday' ? Number(d.date.slice(8)) : DOW[d.dow]}</span>
				{#if show.changes}
					{#each d.changes.filter((c) => !hidden[c.personId]) as c, i (i)}
						<span class="chg" style:color={colours[c.personId]} style:right={`${14 + i * 9}px`}>{c.place === 'home' ? 'H' : 'W'}</span>
					{/each}
				{/if}
				{#if show.events && d.events.length}<span class="ev" title={d.events.map((e) => e.title).join(', ')}>&#9679;</span>{/if}
				<div class="layers">
					{#if show.closures}
						{#each d.children.filter((c) => !hidden[c.childId]) as c (c.childId)}
							<span class="stripe {c.part}" style:background={colours[c.childId]}></span>
						{/each}
					{/if}
					{#if show.leave}
						{#each d.adults.filter((a) => !hidden[a.personId]) as a (a.bookingId)}
							<span class="block {a.part}" class:tentative={a.status === 'planned'} class:parental={a.type === 'parental'} style:background={colours[a.personId]}></span>
						{/each}
					{/if}
					{#if show.parttime}
						{#each d.offAdults.filter((id) => !hidden[id]) as id (id)}
							<span class="off" style:border-color={colours[id]}></span>
						{/each}
					{/if}
				</div>
			</div>
		{/each}
		{#each Array.from({ length: cols - lead - m.days.length }) as _, i (i)}<div class="cell blank"></div>{/each}
	{/each}
</div>

{#if selStart && selEnd && !dragging}
	<section class="panel selection">
		<div class="row" style="justify-content: space-between">
			<h2 style="margin:0">{fmtRange(selStart, selEnd)}</h2>
			<div class="row">
				<a class="button secondary" href={`/cover?from=${selStart}&to=${selEnd}`}>See cover for these days</a>
				<button class="secondary" onclick={clear}>Clear</button>
			</div>
		</div>
		{#if data.adults.length}
			{#key selStart + selEnd}
				<BookingForm adults={data.adults} children={data.children} prefill={{ start: selStart, end: selEnd, personId: '' }} back={`/planner?year=${data.year}`} />
			{/key}
		{:else}
			<p>Add adults on <a href="/setup">Setup</a> first.</p>
		{/if}
	</section>
{/if}

<style>
	.head { display: flex; justify-content: space-between; align-items: center; }
	.yr { font-size: 1.2rem; }
	.legend { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: center; padding: 0.6rem 1rem; }
	.sep { width: 1px; height: 1.2rem; background: var(--line); }
	.key { display: inline-block; width: 0.8rem; height: 0.8rem; vertical-align: middle; margin-left: 0.4rem; border-radius: 2px; }
	.key.bh { background: var(--bh); }
	.key.gap { background: #f6c9c3; }
	.key.partial { background: #fbe1b0; }
	.grid {
		display: grid;
		grid-template-columns: 2.6rem repeat(31, minmax(1.9rem, 1fr));
		gap: 2px;
		user-select: none;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 0.5rem;
	}
	.dnum { text-align: center; font-size: 0.72rem; color: var(--muted); }
	.mlabel { font-weight: 600; font-size: 0.85rem; display: flex; align-items: center; }
	.cell { position: relative; height: 3.4rem; border: 1px solid #e6eaed; border-radius: 3px; background: #fff; cursor: crosshair; overflow: hidden; }
	.cell.blank { background: transparent; border: none; cursor: default; }
	.cell.weekend { background: var(--weekend); }
	.cell.bh { border-top: 4px solid var(--bh); }
	.cell.gap { background: #fbe0dc; }
	.cell.partial { background: #fdf0d5; }
	.cell.today { outline: 2px solid var(--ink); }
	.cell.sel { outline: 2px solid var(--accent); background: #d7eceb; }
	.dow { position: absolute; top: 1px; left: 3px; font-size: 0.62rem; color: var(--muted); }
	.align { gap: 0.6rem; margin: 0 0 0.4rem; }
	.align .on { font-weight: 700; text-decoration: none; color: var(--ink); }
	.dnum.wkend { color: var(--muted); }
	.chg { position: absolute; top: -1px; font-size: 0.6rem; font-weight: 700; }
	.ev { position: absolute; top: -1px; right: 3px; font-size: 0.7rem; color: #555; }
	.layers { position: absolute; left: 2px; right: 2px; bottom: 2px; top: 0.9rem; display: flex; flex-direction: column; gap: 1px; justify-content: flex-end; }
	.stripe { height: 4px; border-radius: 1px; opacity: 0.9; }
	.block { height: 8px; border-radius: 2px; }
	.stripe.am, .block.am { width: 50%; }
	.stripe.pm, .block.pm { width: 50%; margin-left: 50%; }
	.block.tentative { opacity: 0.4; }
	.block.parental { background-image: repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.55) 0 2px, transparent 2px 5px) !important; }
	.off { height: 6px; border: 1px dashed; border-radius: 2px; }
	.selection { margin-top: 1rem; }
</style>
