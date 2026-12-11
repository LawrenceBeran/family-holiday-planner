<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { CLOSURE_KIND_LABEL, PART_LABEL, fmtDate } from '#lib/format.ts';
	import { academicYearOf, diffDays, easterSunday, type Closure } from '@fhp/rules';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const e = $derived(data.editing);
	let start = $state('');
	$effect(() => {
		start = data.editing?.start ?? '';
	});

	// Copy preview rows, kept while the person edits them (and if saving fails).
	type Row = Closure & { include: boolean };
	let preview = $state<Row[]>([]);
	let previewTarget = $state<number | null>(null);
	let previewSource = $state<string | null>(null);
	$effect(() => {
		if (form && 'preview' in form && form.preview) {
			preview = form.preview.map((c) => ({ ...c, include: true }));
			previewTarget = form.target ?? null;
			previewSource = form.sourceName ?? null;
		}
		if (form && form.form === 'copy' && 'message' in form && form.message) preview = [];
	});

	let copySource = $state('');
	const weekdays = (a: string, b: string) => {
		let n = 0;
		for (let i = 0; i <= diffDays(a, b); i++) {
			const d = new Date(a + 'T00:00:00Z');
			d.setUTCDate(d.getUTCDate() + i);
			if (d.getUTCDay() % 6 !== 0) n++;
		}
		return n;
	};
	const ay = (y: number) => `${y}/${String(y + 1).slice(2)}`;
	// Closures grouped by school year (1 September to 31 August), newest year last.
	const groups = $derived.by(() => {
		const out: { year: number; closures: typeof data.school.closures }[] = [];
		for (const c of data.school.closures) {
			const y = academicYearOf(c.start);
			const last = out[out.length - 1];
			if (last && last.year === y) last.closures.push(c);
			else out.push({ year: y, closures: [c] });
		}
		return out;
	});
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<p><a href="/schools">Schools</a></p>
<h1>{data.school.name}</h1>

<section class="panel">
	<FormMessage {form} name="school" />
	<form method="POST" action="?/rename" class="row" use:enhance={keep}>
		<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.school.name} required /></div>
		<div class="field"><label for="url">Term dates web page</label><input id="url" name="url" type="url" size="40" value={data.school.url ?? ''} /></div>
		<div class="field"><button>Save</button></div>
		{#if data.school.url}<div class="field"><a href={data.school.url} target="_blank" rel="noreferrer">Open term dates</a></div>{/if}
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">{e ? 'Edit closure' : 'Closures'}</h2>
	<FormMessage {form} name="closure" />
	{#key e?.id}
		<form method="POST" action={e ? `?/saveClosure&edit=${e.id}` : '?/saveClosure'} class="row" use:enhance={e ? undefined : keep}>
			<input type="hidden" name="id" value={e?.id ?? ''} />
			<div class="field">
				<label for="kind">Type</label>
				<select id="kind" name="kind" value={e?.kind ?? 'holiday'}>{#each Object.entries(CLOSURE_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
			</div>
			<div class="field"><label for="start">First day off</label><input id="start" name="start" type="date" bind:value={start} required /></div>
			<div class="field"><label for="end">Last day off</label><input id="end" name="end" type="date" value={e?.end ?? ''} min={start} /></div>
			<div class="field">
				<label for="part">Part</label>
				<select id="part" name="part" value={e?.part ?? 'full'}><option value="full">Full day</option><option value="am">Morning only</option><option value="pm">Afternoon only</option></select>
			</div>
			<div class="field"><label for="title">Name (optional)</label><input id="title" name="title" type="text" value={e?.title ?? ''} placeholder="e.g. October half term" /></div>
			<div class="field"><button>{e ? 'Save changes' : 'Add'}</button></div>
			{#if e}<div class="field"><a class="button secondary" href="?">Cancel</a></div>{/if}
		</form>
	{/key}
	<p class="small muted">Enter the days the school is closed, including half terms, not the term dates. Weekends inside a closure are ignored. Bank holidays are added automatically.</p>
	<table>
		<thead><tr><th>Type</th><th>Name</th><th>Dates</th><th class="num">Weekdays</th><th></th></tr></thead>
		<tbody>
			{#each groups as g (g.year)}
				<tr class="year"><th colspan="5">School year {ay(g.year)} <span class="muted small">(1 Sep {g.year} to 31 Aug {g.year + 1})</span></th></tr>
				{#each g.closures as c (c.id)}
					<tr class:past={c.end < data.today} class:editing={c.id === e?.id}>
						<td>{CLOSURE_KIND_LABEL[c.kind] ?? c.kind}</td>
						<td>{c.title}</td>
						<td>{c.start === c.end ? fmtDate(c.start) : `${fmtDate(c.start)} to ${fmtDate(c.end)}`}{c.part && c.part !== 'full' ? ` (${PART_LABEL[c.part]})` : ''}</td>
						<td class="num">{c.part && c.part !== 'full' ? 0.5 : weekdays(c.start, c.end)}</td>
						<td>
							<a href={`?edit=${c.id}`}>Edit</a>
							<form method="POST" action="?/deleteClosure" class="inline" use:enhance>
								<input type="hidden" name="id" value={c.id} /> <button class="link">Remove</button>
							</form>
						</td>
					</tr>
				{/each}
			{:else}
				<tr><td colspan="5" class="muted">No closures yet.</td></tr>
			{/each}
		</tbody>
	</table>
</section>

<section class="panel">
	<h2 style="margin-top:0">Copy closures</h2>
	<FormMessage {form} name="copy" />
	<p class="small muted">
		A closure belongs to the school year (1 September to 31 August) it starts in, so a summer holiday starting in July belongs to the year that is ending.
		Copying this school's year moves every closure 52 weeks on, so each keeps its weekday. Copying from another school keeps the same dates.
		Either way you check and edit the dates before anything is saved; Easter in particular moves from year to year.
	</p>
	<form method="POST" action="?/previewCopy" class="row" use:enhance={keep}>
		<div class="field">
			<label for="source">Copy from</label>
			<select id="source" name="source" bind:value={copySource}>
				<option value="">This school, into the next year</option>
				{#each data.others as o (o.id)}<option value={o.id}>{o.name}, same year</option>{/each}
			</select>
		</div>
		{#if copySource === ''}
			<div class="field">
				<label for="year">School year</label>
				<select id="year" name="year">
					{#each data.years as y (y.year)}<option value={y.year}>{ay(y.year)}: {y.count} closure{y.count === 1 ? '' : 's'}, {y.first} to {y.last}</option>{/each}
				</select>
			</div>
		{:else}
			<div class="field">
				<label for="year2">School year (starting September)</label>
				<input id="year2" name="year" type="number" min="2000" max="2100" value={Number(data.today.slice(0, 4)) - (data.today.slice(5) < '09-01' ? 1 : 0)} />
			</div>
		{/if}
		<div class="field"><button class="secondary">Show the dates to copy</button></div>
	</form>

	{#if preview.length}
		<h3>Check the dates{previewTarget ? ` for ${ay(previewTarget)}` : ''}{previewSource ? `, copied from ${previewSource}` : ''}</h3>
		{#if previewTarget}
			<p class="small">Easter Sunday {previewTarget + 1} is {fmtDate(easterSunday(previewTarget + 1))}. Check the Easter holiday and the dates around it.</p>
		{/if}
		<form method="POST" action="?/confirmCopy" use:enhance={keep}>
			<input type="hidden" name="rows" value={preview.length} />
			<table>
				<thead><tr><th>Copy</th><th>Type</th><th>Name</th><th>First day off</th><th>Last day off</th><th>Part</th></tr></thead>
				<tbody>
					{#each preview as r, i (i)}
						<tr class:skipped={!r.include}>
							<td><input type="checkbox" name={`include_${i}`} bind:checked={r.include} aria-label="Copy this row" /></td>
							<td>
								<select name={`kind_${i}`} bind:value={r.kind}>{#each Object.entries(CLOSURE_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
							</td>
							<td><input type="text" name={`title_${i}`} bind:value={r.title} /></td>
							<td><input type="date" name={`start_${i}`} bind:value={r.start} /></td>
							<td><input type="date" name={`end_${i}`} bind:value={r.end} min={r.start} /></td>
							<td>
								<select name={`part_${i}`} bind:value={r.part}><option value="full">Full day</option><option value="am">Morning</option><option value="pm">Afternoon</option></select>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<div class="row" style="margin-top: 0.6rem">
				<button>Save these closures</button>
				<button type="button" class="secondary" onclick={() => (preview = [])}>Cancel</button>
			</div>
		</form>
	{/if}
</section>

<section class="panel">
	<form method="POST" action="?/remove" onsubmit={(ev) => { if (!confirm('Remove this school and all its closures?')) ev.preventDefault(); }}>
		<button class="danger">Remove school</button>
	</form>
</section>

<style>
	tr.past td { color: var(--muted); }
	tr.editing td { background: #d7eceb; }
	tr.skipped td { opacity: 0.5; }
	tr.year th { padding-top: 1rem; color: var(--ink); font-size: 0.95rem; border-bottom: 2px solid var(--line); }
</style>
