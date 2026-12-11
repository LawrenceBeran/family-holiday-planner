<script lang="ts">
	import { page } from '$app/state';
	import { actionUrl } from '#lib/format.ts';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import Warnings from '#lib/components/Warnings.svelte';
	import { EVENT_KIND_LABEL, fmtRange } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const names = $derived(Object.fromEntries(data.people.map((p) => [p.id, p.name])));
	const e = $derived(data.editing);
</script>

<h1>Events and trips</h1>

<div class="grid2">
	<section class="panel">
		<h2 style="margin-top:0">{e ? 'Edit event' : 'Add an event'}</h2>
		<FormMessage {form} name="event" />
		{#key e?.id}
			<form method="POST" action={actionUrl(page.url, 'save')}>
				<input type="hidden" name="id" value={e?.id ?? ''} />
				<div class="row">
					<div class="field"><label for="title">Name</label><input id="title" name="title" type="text" value={e?.title ?? ''} required /></div>
					<div class="field">
						<label for="kind">Type</label>
						<select id="kind" name="kind" value={e?.kind ?? 'family-trip'}>{#each Object.entries(EVENT_KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}</select>
					</div>
				</div>
				<div class="row">
					<div class="field"><label for="start">From</label><input id="start" name="start" type="date" value={e?.start ?? ''} required /></div>
					<div class="field"><label for="end">To</label><input id="end" name="end" type="date" value={e?.end ?? ''} /></div>
				</div>
				<div class="field">
					<span class="small muted">Who is going</span>
					<div class="row">
						{#each data.people as p (p.id)}
							<label class="check"><input type="checkbox" name="personIds" value={p.id} checked={e?.personIds.includes(p.id) ?? false} /> {p.name}</label>
						{/each}
					</div>
				</div>
				<label class="check"><input type="checkbox" name="childAway" checked={e?.childAway ?? false} /> Children going are away (no cover needed for them)</label>
				<label class="check"><input type="checkbox" name="blocksCover" checked={e?.blocksCover ?? false} /> Adults going cannot look after the other children</label>
				<div class="row" style="margin-top: 0.8rem">
					<button>{e ? 'Save' : 'Add'}</button>
					{#if e}<a class="button secondary" href="/events">Cancel</a>{/if}
				</div>
			</form>
		{/key}
	</section>
	<section class="panel">
		<h2 style="margin-top:0">Term-time checks</h2>
		<Warnings warnings={data.warnings} empty="No family trips fall in term time." />
	</section>
</div>

<section class="panel">
	<p><a href={data.showPast ? '/events' : '/events?past'}>{data.showPast ? 'Hide past events' : 'Show past events'}</a></p>
	<table>
		<thead><tr><th>Event</th><th>Type</th><th>Dates</th><th>Who</th><th></th></tr></thead>
		<tbody>
			{#each data.events as ev (ev.id)}
				<tr>
					<td>{ev.title}</td>
					<td>{EVENT_KIND_LABEL[ev.kind]}</td>
					<td>{fmtRange(ev.start, ev.end)}</td>
					<td class="small">
						{ev.personIds.map((id) => names[id]).filter(Boolean).join(', ')}
						{#if ev.childAway}<span class="badge">away</span>{/if}
						{#if ev.blocksCover}<span class="badge">no cover</span>{/if}
					</td>
					<td>
						<a href={`?edit=${ev.id}`}>Edit</a>
						<form method="POST" action={actionUrl(page.url, 'delete')} class="inline" use:enhance>
							<input type="hidden" name="id" value={ev.id} /> <button class="link">Delete</button>
						</form>
					</td>
				</tr>
			{:else}
				<tr><td colspan="5" class="muted">No events.</td></tr>
			{/each}
		</tbody>
	</table>
</section>
