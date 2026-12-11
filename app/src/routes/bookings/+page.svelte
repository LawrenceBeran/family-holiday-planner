<script lang="ts">
	import { page } from '$app/state';
	import { actionUrl } from '#lib/format.ts';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import Warnings from '#lib/components/Warnings.svelte';
	import BookingForm from '#lib/components/BookingForm.svelte';
	import { STATUS_LABEL, TYPE_LABEL, fmtDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const halfNote = (b: { start: string; end: string; startHalf: string; endHalf: string }) =>
		[b.startHalf === 'pm' ? 'from PM' : '', b.endHalf === 'am' ? 'to AM' : ''].filter(Boolean).join(', ');
</script>

<h1>Leave</h1>

<div class="grid2">
	<section class="panel">
		<h2 style="margin-top:0">{data.editing ? 'Edit booking' : 'Book leave'}</h2>
		<FormMessage {form} name="booking" />
		{#key data.editing?.id ?? data.prefill.start}
			<BookingForm adults={data.adults} children={data.children} booking={data.editing} prefill={data.prefill} />
		{/key}
	</section>
	<section class="panel">
		<h2 style="margin-top:0">Booking checks</h2>
		<Warnings warnings={data.warnings} empty="No problems with current bookings." />
	</section>
</div>

<section class="panel">
	<form method="GET" class="row">
		<div class="field">
			<label for="year">Year</label>
			<input id="year" name="year" type="number" value={data.year} min="2000" max="2100" />
		</div>
		<div class="field">
			<label for="person">Person</label>
			<select id="person" name="person" value={data.person}>
				<option value="">Everyone</option>
				{#each data.adults as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
			</select>
		</div>
		<div class="field"><button class="secondary">Show</button></div>
	</form>
	<table>
		<thead><tr><th>Who</th><th>Type</th><th>Dates</th><th>Uses</th><th>Status</th><th>Notes</th><th></th></tr></thead>
		<tbody>
			{#each data.bookings as b (b.id)}
				<tr class:cancelled={b.status === 'cancelled' || b.status === 'postponed'}>
					<td>{b.personName}</td>
					<td>{TYPE_LABEL[b.type]}{b.childName ? ` (${b.childName})` : ''}</td>
					<td>{b.start === b.end ? fmtDate(b.start) : `${fmtDate(b.start)} to ${fmtDate(b.end)}`} <span class="muted small">{halfNote(b)}</span></td>
					<td>{b.cost}</td>
					<td><span class="badge">{STATUS_LABEL[b.status]}</span></td>
					<td class="small">{b.notes ?? ''}</td>
					<td>
						<a href={`?edit=${b.id}&year=${data.year}`}>Edit</a>
						<form method="POST" action={actionUrl(page.url, 'delete')} class="inline" use:enhance onsubmit={(e) => { if (!confirm('Delete this booking?')) e.preventDefault(); }}>
							<input type="hidden" name="id" value={b.id} /> <button class="link">Delete</button>
						</form>
					</td>
				</tr>
			{:else}
				<tr><td colspan="7" class="muted">No bookings in {data.year}.</td></tr>
			{/each}
		</tbody>
	</table>
</section>

<style>
	tr.cancelled td { color: var(--muted); text-decoration: line-through; }
</style>
