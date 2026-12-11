<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import TermBar from '#lib/components/TermBar.svelte';
	import { CLOSURE_KIND_LABEL, PART_LABEL, fmtDate } from '#lib/format.ts';
	import { academicYearOf, diffDays, easterSunday, missingTerms } from '@fhp/rules';
	import type { CopyRow } from './+page.server.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const e = $derived(data.editing);
	const et = $derived(data.editingTerm);
	let start = $state('');
	let termStart = $state('');
	let termEnd = $state('');
	let halfStart = $state('');
	let halfEnd = $state('');
	let termFormKey = $state(0);
	$effect(() => {
		start = data.editing?.start ?? '';
		termStart = data.editingTerm?.start ?? '';
		termEnd = data.editingTerm?.end ?? '';
		halfStart = data.editingTerm?.halfTermStart ?? '';
		halfEnd = data.editingTerm?.halfTermEnd ?? '';
	});
	// After a term is added, clear every date so the next one starts blank.
	const addTerm = () => async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		if (result.type === 'success') {
			termStart = '';
			termEnd = '';
			halfStart = '';
			halfEnd = '';
			termFormKey++;
		}
	};

	// Copy preview rows, kept while the person edits them (and if saving fails).
	type Row = CopyRow & { include: boolean };
	let preview = $state<Row[]>([]);
	let previewTarget = $state<number | null>(null);
	let previewSource = $state<string | null>(null);
	$effect(() => {
		if (form && 'preview' in form && form.preview) {
			preview = (form.preview as CopyRow[]).map((r) => ({ ...r, include: true }));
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
	const span = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtDate(a)} to ${fmtDate(b)}`);

	// One timeline per school year: terms, the breaks they imply and closures entered by hand.
	type Item =
		| { type: 'term'; id: string; start: string; end: string; title: string; half: string | null }
		| { type: 'break' | 'half'; id: string; termId: string; start: string; end: string; title: string; renamed: boolean }
		| { type: 'closure'; id: string; start: string; end: string; title: string; kind: string; part: string };
	const groups = $derived.by(() => {
		const items: Item[] = [
			...data.school.terms.map((t) => ({
				type: 'term' as const,
				id: t.id!,
				start: t.start,
				end: t.end,
				title: t.title,
				half: t.halfTermStart && t.halfTermEnd ? span(t.halfTermStart, t.halfTermEnd) : null
			})),
			...data.school.closures.map((c): Item => {
				if (c.fromTerm) {
					const term = data.school.terms.find((t) => t.id === c.fromTerm!.termId);
					return { type: c.fromTerm.type === 'break' ? 'break' : 'half', id: c.id!, termId: c.fromTerm.termId!, start: c.start, end: c.end, title: c.title, renamed: !!term?.breakAfter };
				}
				return { type: 'closure', id: c.id!, start: c.start, end: c.end, title: c.title, kind: c.kind, part: c.part ?? 'full' };
			})
		].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.type === 'term' ? -1 : 1));
		const out: { year: number; items: Item[]; daysOff: number }[] = [];
		for (const it of items) {
			const y = academicYearOf(it.start);
			const off = it.type === 'term' ? 0 : it.type === 'closure' && it.part !== 'full' ? 0.5 : weekdays(it.start, it.end);
			const last = out[out.length - 1];
			if (last && last.year === y) {
				last.items.push(it);
				last.daysOff += off;
			} else out.push({ year: y, items: [it], daysOff: off });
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

<section class="panel" id="terms">
	<h2 style="margin-top:0">{et ? `Edit ${et.title}` : 'Add a term'}</h2>
	<FormMessage {form} name="term" />
	<TermBar
		terms={data.school.terms}
		closures={data.school.closures}
		editingId={et?.id ?? null}
		today={data.today}
		bind:start={termStart}
		bind:end={termEnd}
		bind:halfStart
		bind:halfEnd
	/>
	{#key `${et?.id}-${termFormKey}`}
		<form method="POST" action={et ? `?/saveTerm&term=${et.id}` : '?/saveTerm'} class="row" use:enhance={et ? undefined : addTerm}>
			<input type="hidden" name="id" value={et?.id ?? ''} />
			<div class="field"><label for="t-start">First day of term</label><input id="t-start" name="start" type="date" bind:value={termStart} required /></div>
			<div class="field"><label for="t-end">Last day of term</label><input id="t-end" name="end" type="date" bind:value={termEnd} min={termStart} required /></div>
			<div class="field"><label for="t-hs">Half term: first day off</label><input id="t-hs" name="halfStart" type="date" bind:value={halfStart} min={termStart} /></div>
			<div class="field"><label for="t-he">Half term: last day off</label><input id="t-he" name="halfEnd" type="date" bind:value={halfEnd} min={halfStart || termStart} /></div>
			<div class="field"><label for="t-title">Name (optional)</label><input id="t-title" name="title" type="text" value={et?.title ?? ''} placeholder="e.g. Autumn term" /></div>
			<div class="field"><button>{et ? 'Save changes' : 'Add term'}</button></div>
			{#if et}<div class="field"><a class="button secondary" href="?">Cancel</a></div>{/if}
		</form>
	{/key}
	<p class="small muted">
		Draw the term on the bar or type its dates. Enter the term dates as the school publishes them. The holidays between terms and each half term are worked out for you and named automatically;
		use Rename on a holiday to change its name. If the school publishes six shorter terms instead, enter each one and leave the half term blank.
	</p>
</section>

<section class="panel" id="closures">
	<h2 style="margin-top:0">{e ? 'Edit day off' : 'Other days off'}</h2>
	<FormMessage {form} name="closure" />
	{#key e?.id}
		<form method="POST" action={e ? `?/saveClosure&edit=${e.id}` : '?/saveClosure'} class="row" use:enhance={e ? undefined : keep}>
			<input type="hidden" name="id" value={e?.id ?? ''} />
			<div class="field">
				<label for="kind">Type</label>
				<select id="kind" name="kind" value={e?.kind ?? 'inset'}>{#each Object.entries(CLOSURE_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
			</div>
			<div class="field"><label for="start">First day off</label><input id="start" name="start" type="date" bind:value={start} required /></div>
			<div class="field"><label for="end">Last day off</label><input id="end" name="end" type="date" value={e?.end ?? ''} min={start} /></div>
			<div class="field">
				<label for="part">Part</label>
				<select id="part" name="part" value={e?.part ?? 'full'}><option value="full">Full day</option><option value="am">Morning only</option><option value="pm">Afternoon only</option></select>
			</div>
			<div class="field"><label for="title">Name (optional)</label><input id="title" name="title" type="text" value={e?.title ?? ''} placeholder="e.g. Staff training" /></div>
			<div class="field"><button>{e ? 'Save changes' : 'Add'}</button></div>
			{#if e}<div class="field"><a class="button secondary" href="?">Cancel</a></div>{/if}
		</form>
	{/key}
	<p class="small muted">INSET days, exam leave and any other day the school is closed during term. Bank holidays are added automatically.</p>
</section>

<section class="panel">
	<h2 style="margin-top:0">School calendar</h2>
	{#if data.renaming}
		<form method="POST" action="?/renameBreak" class="row rename">
			<input type="hidden" name="termId" value={data.renaming.id} />
			<div class="field">
				<label for="r-title">Name for the holiday after {data.renaming.title}</label>
				<input id="r-title" name="title" type="text" value={data.renaming.breakAfter ?? ''} placeholder="Leave blank for the automatic name" />
			</div>
			<div class="field"><button>Save name</button></div>
			<div class="field"><a class="button secondary" href="?">Cancel</a></div>
		</form>
	{/if}
	<table>
		<thead><tr><th>Type</th><th>Name</th><th>Dates</th><th class="num">Weekdays off</th><th></th></tr></thead>
		<tbody>
			{#each groups as g (g.year)}
				<tr class="year">
					<th colspan="3">School year {ay(g.year)} <span class="muted small">(1 Sep {g.year} to 31 Aug {g.year + 1})</span></th>
					<th class="num">{g.daysOff} <span class="muted small">in total</span></th>
					<th></th>
				</tr>
				{#each g.items as it (it.type + it.id)}
					<tr class:past={it.end < data.today} class:term={it.type === 'term'} class:editing={it.id === e?.id || it.id === et?.id}>
						{#if it.type === 'term'}
							<td>Term</td>
							<td>{it.title}</td>
							<td>{span(it.start, it.end)}{#if it.half}<br /><span class="small muted">Half term {it.half}</span>{/if}</td>
							<td class="num"></td>
							<td>
								<a href={`?term=${it.id}#terms`}>Edit</a>
								<form method="POST" action="?/deleteTerm" class="inline" use:enhance>
									<input type="hidden" name="id" value={it.id} /> <button class="link">Remove</button>
								</form>
							</td>
						{:else if it.type === 'closure'}
							<td>{CLOSURE_KIND_LABEL[it.kind] ?? it.kind}</td>
							<td>{it.title}</td>
							<td>{span(it.start, it.end)}{it.part !== 'full' ? ` (${PART_LABEL[it.part as 'am' | 'pm']})` : ''}</td>
							<td class="num">{it.part !== 'full' ? 0.5 : weekdays(it.start, it.end)}</td>
							<td>
								<a href={`?edit=${it.id}#closures`}>Edit</a>
								<form method="POST" action="?/deleteClosure" class="inline" use:enhance>
									<input type="hidden" name="id" value={it.id} /> <button class="link">Remove</button>
								</form>
							</td>
						{:else}
							<td>{it.type === 'half' ? 'Half term' : 'Holiday'}</td>
							<td>{it.title}{#if it.type === 'break' && !it.renamed}{' '}<span class="small muted">(automatic name)</span>{/if}</td>
							<td>{span(it.start, it.end)}</td>
							<td class="num">{weekdays(it.start, it.end)}</td>
							<td>{#if it.type === 'break'}<a href={`?rename=${it.termId}`}>Rename</a>{:else}<span class="small muted">From the term</span>{/if}</td>
						{/if}
					</tr>
				{/each}
			{:else}
				<tr><td colspan="5" class="muted">No term dates yet.</td></tr>
			{/each}
		</tbody>
	</table>
	{#each missingTerms(data.school.terms) as m (m.after.id)}
		<p class="small gapwarn">Terms are missing between {m.after.title} (ends {fmtDate(m.after.end)}) and {m.before.title} (starts {fmtDate(m.before.start)}), so nothing is counted as a holiday in that gap.</p>
	{/each}
	{#if data.school.terms.length}
		{@const last = data.school.terms[data.school.terms.length - 1]!}
		<p class="small muted">Totals count weekdays off in each school year: holidays, half terms and other days off. Bank holidays in term time are not included.</p>
	<p class="small muted">Holidays are known up to the last term entered, which ends on {fmtDate(last.end)}. Add the next term so the holiday after it is counted.</p>
	{/if}
</section>

<section class="panel">
	<h2 style="margin-top:0">Copy a school year</h2>
	<FormMessage {form} name="copy" />
	<p class="small muted">
		Copying this school's year moves every term and day off 52 weeks on, so each keeps its weekday. Copying from another school keeps the same dates.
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
					{#each data.years as y (y.year)}
						<option value={y.year}>{ay(y.year)}: {[y.terms ? `${y.terms} term${y.terms === 1 ? '' : 's'}` : '', y.closures ? `${y.closures} other day${y.closures === 1 ? '' : 's'} off` : ''].filter(Boolean).join(', ')}</option>
					{/each}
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
			<p class="small">Easter Sunday {previewTarget + 1} is {fmtDate(easterSunday(previewTarget + 1))}. Check the spring and summer terms around it.</p>
		{/if}
		<form method="POST" action="?/confirmCopy" use:enhance={keep}>
			<input type="hidden" name="rows" value={preview.length} />
			<table>
				<thead><tr><th>Copy</th><th>Type</th><th>Name</th><th>First day</th><th>Last day</th><th>Half term or part of day</th></tr></thead>
				<tbody>
					{#each preview as r, i (i)}
						<tr class:skipped={!r.include}>
							<td><input type="checkbox" name={`include_${i}`} bind:checked={r.include} aria-label="Copy this row" /><input type="hidden" name={`type_${i}`} value={r.type} /></td>
							{#if r.type === 'term'}
								<td>Term<input type="hidden" name={`breakAfter_${i}`} value={r.term.breakAfter ?? ''} /></td>
								<td><input type="text" name={`title_${i}`} bind:value={r.term.title} /></td>
								<td><input type="date" name={`start_${i}`} bind:value={r.term.start} /></td>
								<td><input type="date" name={`end_${i}`} bind:value={r.term.end} min={r.term.start} /></td>
								<td class="nowrap">
									<input type="date" name={`halfStart_${i}`} bind:value={r.term.halfTermStart} aria-label="Half term first day off" /> to
									<input type="date" name={`halfEnd_${i}`} bind:value={r.term.halfTermEnd} aria-label="Half term last day off" />
								</td>
							{:else}
								<td>
									<select name={`kind_${i}`} bind:value={r.closure.kind}>{#each Object.entries(CLOSURE_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
								</td>
								<td><input type="text" name={`title_${i}`} bind:value={r.closure.title} /></td>
								<td><input type="date" name={`start_${i}`} bind:value={r.closure.start} /></td>
								<td><input type="date" name={`end_${i}`} bind:value={r.closure.end} min={r.closure.start} /></td>
								<td>
									<select name={`part_${i}`} bind:value={r.closure.part}><option value="full">Full day</option><option value="am">Morning</option><option value="pm">Afternoon</option></select>
								</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
			<div class="row" style="margin-top: 0.6rem">
				<button>Save these dates</button>
				<button type="button" class="secondary" onclick={() => (preview = [])}>Cancel</button>
			</div>
		</form>
	{/if}
</section>

<section class="panel">
	<form method="POST" action="?/remove" onsubmit={(ev) => { if (!confirm('Remove this school and all its terms and closures?')) ev.preventDefault(); }}>
		<button class="danger">Remove school</button>
	</form>
</section>

<style>
	tr.past td { color: var(--muted); }
	tr.term td { background: #f3f6f6; }
	tr.editing td { background: #d7eceb; }
	tr.skipped td { opacity: 0.5; }
	tr.year th { padding-top: 1rem; color: var(--ink); font-size: 0.95rem; border-bottom: 2px solid var(--line); }
	.rename { margin-bottom: 0.8rem; }
	.nowrap { white-space: nowrap; }
	.gapwarn { color: #8a5a00; background: #fff4dc; padding: 0.4rem 0.6rem; border-radius: 4px; }
</style>
