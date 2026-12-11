<script lang="ts">
	import { page } from '$app/state';
	import { actionUrl } from '#lib/format.ts';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { PART_LABEL, fmtDate, fmtRange } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let start = $state('');
	let end = $state('');
	const STATUS = { covered: 'Covered', partial: 'Partly covered', gap: 'Gap' } as const;
	const childNames = (ids: string[]) => (ids.length ? ids.map((id) => data.children.find((c) => c.id === id)?.name).join(', ') : 'All children');
	function pick(a: string, b: string) {
		start = a;
		end = b;
		document.getElementById('cover-form')?.scrollIntoView({ behavior: 'smooth' });
	}
</script>

<h1>School cover</h1>

<section class="panel">
	<form method="GET" class="row">
		<div class="field"><label for="from">From</label><input id="from" name="from" type="date" value={data.from} /></div>
		<div class="field"><label for="to">To</label><input id="to" name="to" type="date" value={data.to} /></div>
		<div class="field"><label class="check"><input type="checkbox" name="gaps" checked={data.onlyGaps} /> Only days that need cover</label></div>
		<div class="field"><button class="secondary">Show</button></div>
	</form>
	{#if !data.hasAdults}<p class="msg error">Add adults on Setup first: with no adults, every closure day shows as a gap.</p>{/if}
	<p>
		{data.totals.all} weekdays with a child out of school between {fmtDate(data.from, false)} and {fmtDate(data.to, false)}.
		<span class="badge gap">{data.totals.gap} gaps</span>
		<span class="badge partial">{data.totals.partial} partly covered</span>
	</p>
	{#if data.ranges.length}
		<p class="small">
			Needs cover:
			{#each data.ranges as r, i (r.start)}
				{#if i},{/if}
				<button class="link" onclick={() => pick(r.start, r.end)}>{fmtRange(r.start, r.end)}</button>
				<span class="badge {r.status}">{r.days}</span>
			{/each}
		</p>
	{/if}
</section>

<div class="layout">
	<section class="panel">
		<table>
			<thead><tr><th>Day</th><th>Status</th><th>Child</th><th>Why</th><th>Morning</th><th>Afternoon</th></tr></thead>
			<tbody>
				{#each data.days as d (d.date)}
					{#each d.children as c, ci (c.childId)}
						{@const am = c.halves.find((h) => h.half === 'am')}
						{@const pm = c.halves.find((h) => h.half === 'pm')}
						<tr class:first={ci === 0}>
							{#if ci === 0}
								<td rowspan={d.children.length}>
									<button class="link" onclick={() => pick(d.date, d.date)}>{fmtDate(d.date)}</button>
								</td>
								<td rowspan={d.children.length}><span class="badge {d.status}">{STATUS[d.status]}</span></td>
							{/if}
							<td><span class="dot" style:background={data.children.find((x) => x.id === c.childId)?.colour}></span>{c.childName}</td>
							<td class="small">{c.away ? 'Away on a trip' : (am ?? pm)?.reason}</td>
							{#each [am, pm] as h, hi (hi)}
								<td class="small">
									{#if c.away}
										<span class="muted">Away</span>
									{:else if !h}
										<span class="muted">At school</span>
									{:else if h.parents.length || (h.home.length && (data.homeWorkingCovers || !h.external.length))}
										{[...h.parents, ...h.home.map((n) => (data.homeWorkingCovers ? `${n} (home)` : `${n} (home, not counted)`))].join(', ')}
									{:else if h.external.length}
										<span class="ext">{h.external.join(', ')}</span>
									{:else}
										<span class="badge gap">Nobody</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				{:else}
					<tr><td colspan="6" class="muted">{data.totals.all ? 'Every day in this period is covered.' : 'No school holidays in this period. Add term dates on the Schools page.'}</td></tr>
				{/each}
			</tbody>
		</table>
	</section>

	<aside>
		<section class="panel" id="cover-form">
			<h2 style="margin-top:0">Add cover</h2>
			<FormMessage {form} name="cover" />
			<form method="POST" action={actionUrl(page.url, 'add')} use:enhance>
				{#if data.coverPeople.length}
					<div class="field">
						<label for="saved">From the saved list</label>
						<select id="saved" name="saved">
							<option value="">Choose...</option>
							{#each data.coverPeople as p (p.id)}<option value={p.name}>{p.name}</option>{/each}
						</select>
					</div>
				{/if}
				<div class="field">
					<label for="name">{data.coverPeople.length ? 'Or type a name' : 'Who'}</label>
					<input id="name" name="name" type="text" placeholder="e.g. Grandma, holiday club" />
				</div>
				<label class="check"><input type="checkbox" name="remember" checked /> Save to the list</label>
				<div class="row" style="margin-top: 0.6rem">
					<div class="field"><label for="start">From</label><input id="start" name="start" type="date" bind:value={start} required /></div>
					<div class="field"><label for="end">To</label><input id="end" name="end" type="date" bind:value={end} min={start} /></div>
				</div>
				<div class="field">
					<label for="part">Part of day</label>
					<select id="part" name="part">{#each ['full', 'am', 'pm'] as p (p)}<option value={p}>{PART_LABEL[p]}</option>{/each}</select>
				</div>
				<div class="field">
					<span class="small muted">Children (none ticked means all)</span>
					{#each data.children as c (c.id)}
						<label class="check"><input type="checkbox" name="childIds" value={c.id} /> {c.name}</label>
					{/each}
				</div>
				<button>Add cover</button>
			</form>
		</section>

		<section class="panel">
			<h2 style="margin-top:0">Cover booked</h2>
			<table>
				<tbody>
					{#each data.cover as c (c.id)}
						<tr>
							<td>
								<strong>{c.name}</strong><br />
								<span class="small">{fmtRange(c.start, c.end)}{c.part !== 'full' ? `, ${PART_LABEL[c.part]}` : ''}</span><br />
								<span class="small muted">{childNames(c.childIds)}</span>
							</td>
							<td>
								<form method="POST" action={actionUrl(page.url, 'delete')} class="inline" use:enhance>
									<input type="hidden" name="id" value={c.id} /><button class="link">Remove</button>
								</form>
							</td>
						</tr>
					{:else}
						<tr><td class="muted">None in this period.</td></tr>
					{/each}
				</tbody>
			</table>
		</section>
	</aside>
</div>

<style>
	.layout { display: grid; grid-template-columns: 1fr 340px; gap: 1rem; align-items: start; }
	tr.first td { border-top: 2px solid var(--line); }
	.ext { color: #1f5fa8; font-weight: 600; }
</style>
