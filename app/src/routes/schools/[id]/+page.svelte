<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { CLOSURE_KIND_LABEL, PART_LABEL, fmtDate } from '#lib/format.ts';
	import { diffDays } from '@fhp/rules';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let start = $state('');
	let end = $state('');
	const weekdays = (a: string, b: string) => {
		let n = 0;
		for (let i = 0; i <= diffDays(a, b); i++) {
			const d = new Date(a + 'T00:00:00Z');
			d.setUTCDate(d.getUTCDate() + i);
			if (d.getUTCDay() % 6 !== 0) n++;
		}
		return n;
	};
	const ayLabel = (y: number) => `${y}/${String(y + 1).slice(2)}`;
</script>

<p><a href="/schools">Schools</a></p>
<h1>{data.school.name}</h1>

<section class="panel">
	<FormMessage {form} name="school" />
	<form method="POST" action="?/rename" class="row" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.school.name} required /></div>
		<div class="field"><label for="url">Term dates web page</label><input id="url" name="url" type="url" size="40" value={data.school.url ?? ''} /></div>
		<div class="field"><button>Save</button></div>
		{#if data.school.url}<div class="field"><a href={data.school.url} target="_blank" rel="noreferrer">Open term dates</a></div>{/if}
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">Closures</h2>
	<FormMessage {form} name="closure" />
	<form method="POST" action="?/addClosure" class="row" use:enhance>
		<div class="field">
			<label for="kind">Type</label>
			<select id="kind" name="kind">{#each Object.entries(CLOSURE_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
		</div>
		<div class="field"><label for="start">First day off</label><input id="start" name="start" type="date" bind:value={start} required /></div>
		<div class="field"><label for="end">Last day off</label><input id="end" name="end" type="date" bind:value={end} min={start} /></div>
		<div class="field">
			<label for="part">Part</label>
			<select id="part" name="part"><option value="full">Full day</option><option value="am">Morning only</option><option value="pm">Afternoon only</option></select>
		</div>
		<div class="field"><label for="title">Name (optional)</label><input id="title" name="title" type="text" placeholder="e.g. October half term" /></div>
		<div class="field"><button>Add</button></div>
	</form>
	<p class="small muted">Enter the days the school is closed, not the term dates. Weekends inside a closure are ignored. Bank holidays are added automatically.</p>
	<table>
		<thead><tr><th>Type</th><th>Name</th><th>Dates</th><th class="num">Weekdays</th><th></th></tr></thead>
		<tbody>
			{#each data.school.closures as c (c.id)}
				<tr class:past={c.end < data.today}>
					<td>{CLOSURE_KIND_LABEL[c.kind]}</td>
					<td>{c.title}</td>
					<td>{c.start === c.end ? fmtDate(c.start) : `${fmtDate(c.start)} to ${fmtDate(c.end)}`}{c.part && c.part !== 'full' ? ` (${PART_LABEL[c.part]})` : ''}</td>
					<td class="num">{c.part && c.part !== 'full' ? 0.5 : weekdays(c.start, c.end)}</td>
					<td>
						<form method="POST" action="?/deleteClosure" class="inline" use:enhance>
							<input type="hidden" name="id" value={c.id} /><button class="link">Remove</button>
						</form>
					</td>
				</tr>
			{:else}
				<tr><td colspan="5" class="muted">No closures yet.</td></tr>
			{/each}
		</tbody>
	</table>
</section>

{#if data.years.length}
	<section class="panel">
		<h2 style="margin-top:0">Copy a year</h2>
		<FormMessage {form} name="copy" />
		<p class="small muted">Copies every closure from one academic year to the next, 52 weeks later, as a starting point. Then fix the dates that differ.</p>
		<form method="POST" action="?/copyYear" class="row" use:enhance>
			<div class="field">
				<label for="year">Copy from</label>
				<select id="year" name="year">{#each data.years as y (y)}<option value={y}>{ayLabel(y)}</option>{/each}</select>
			</div>
			<div class="field"><button class="secondary">Copy to the next year</button></div>
		</form>
	</section>
{/if}

<section class="panel">
	<form method="POST" action="?/remove" onsubmit={(e) => { if (!confirm('Remove this school and all its closures?')) e.preventDefault(); }}>
		<button class="danger">Remove school</button>
	</form>
</section>

<style>
	tr.past td { color: var(--muted); }
</style>
