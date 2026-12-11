<script lang="ts">
	import { enhance } from '$app/forms';
	import EmploymentForm from '#lib/components/EmploymentForm.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { daysPerWeek } from '@fhp/rules';
	import { fmtDate, fmtNum } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let kind = $state('carried');
	let yearIdx = $state(1);
	const KIND_LABEL: Record<string, string> = { carried: 'Carried forward (CFw)', bought: 'Bought holiday (FxH)', manual: 'Other adjustment' };
	const editing = $derived(data.employments.find((e) => e.id === data.editing) ?? null);
</script>

<p><a href="/setup">Setup</a></p>
<h1><span class="dot" style:background={data.person.colour}></span>{data.person.name}</h1>

<section class="panel">
	<FormMessage {form} name="person" />
	<form method="POST" action="?/rename" class="row" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.person.name} required /></div>
		<div class="field"><label for="colour">Colour</label><input id="colour" name="colour" type="color" value={data.person.colour} /></div>
		<div class="field"><button>Save</button></div>
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">Employment</h2>
	<FormMessage {form} name="employment" />
	{#if editing || data.adding}
		<form method="POST" action="?/saveEmployment">
			{#key editing?.id}
				<EmploymentForm employment={editing} today={data.today} />
			{/key}
			<div class="row" style="margin-top: 1rem">
				<button>Save employment</button>
				{#if data.employments.length}<a class="button secondary" href="?">Cancel</a>{/if}
			</div>
		</form>
	{:else}
		<table>
			<thead><tr><th>Employer</th><th>Dates</th><th>Pattern</th><th>Allowance</th><th>Leave year</th><th></th></tr></thead>
			<tbody>
				{#each data.employments as e (e.id)}
					{@const t = e.terms[e.terms.length - 1]}
					<tr>
						<td>{e.employer}</td>
						<td>{fmtDate(e.startDate, false)} to {e.endDate ? fmtDate(e.endDate, false) : 'now'}</td>
						<td>{t ? `${daysPerWeek(t.pattern)} days a week` : ''}{e.terms.length > 1 ? ` (${e.terms.length} periods)` : ''}</td>
						<td>{t?.allowanceDays} days{e.bankHolidaysIncluded ? ' incl. bank holidays' : ' + bank holidays'}</td>
						<td>From {e.leaveYearStart}</td>
						<td>
							<a href={`?edit=${e.id}`}>Edit</a>
							<form method="POST" action="?/deleteEmployment" class="inline" use:enhance onsubmit={(ev) => { if (!confirm('Remove this employment?')) ev.preventDefault(); }}>
								<input type="hidden" name="id" value={e.id} /> <button class="link">Remove</button>
							</form>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p><a href="?add">Add another employment</a></p>
	{/if}
</section>

<section class="panel" id="adjustments">
	<h2 style="margin-top:0">Carried forward, bought and adjusted days</h2>
	<p class="small muted">Bought (FxH) days and carried forward (CFw) days are added here, per leave year.</p>
	<FormMessage {form} name="adjustment" />
	{#if data.suggestion && data.suggestion.days !== null}
		<p class="small muted">
			On current bookings, {fmtNum(data.suggestion.remaining)} days are left this leave year; up to {fmtNum(data.suggestion.days)} could carry into the year starting
			{fmtDate(data.suggestion.into, false)}, to be used by {fmtDate(data.suggestion.expiry, false)}.
		</p>
	{/if}
	<table>
		<thead><tr><th>Leave year from</th><th>Type</th><th class="num">Days</th><th>Use by</th><th>Note</th><th></th></tr></thead>
		<tbody>
			{#each data.adjustments as a (a.id)}
				<tr>
					<td>{fmtDate(a.leaveYearStart, false)}</td>
					<td>{KIND_LABEL[a.kind]}</td>
					<td class="num">{fmtNum(a.days)}</td>
					<td>{a.expiry ? fmtDate(a.expiry, false) : ''}</td>
					<td>{a.note ?? ''}</td>
					<td>
						<form method="POST" action="?/deleteAdjustment" class="inline" use:enhance>
							<input type="hidden" name="id" value={a.id} /><button class="link">Remove</button>
						</form>
					</td>
				</tr>
			{:else}
				<tr><td colspan="6" class="muted">None yet.</td></tr>
			{/each}
		</tbody>
	</table>
	{#if data.leaveYears.length}
		{@const ly = data.leaveYears[yearIdx]}
		<form method="POST" action="?/addAdjustment" class="row" style="margin-top: 0.8rem" use:enhance>
			<div class="field">
				<label for="ly">Leave year</label>
				<select id="ly" bind:value={yearIdx}>
					{#each data.leaveYears as y, i (y.start)}<option value={i}>{fmtDate(y.start, false)} to {fmtDate(y.end, false)}</option>{/each}
				</select>
				<input type="hidden" name="leaveYearStart" value={ly?.start} />
			</div>
			<div class="field">
				<label for="kind">Type</label>
				<select id="kind" name="kind" bind:value={kind}>
					{#each Object.entries(KIND_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}
				</select>
			</div>
			<div class="field"><label for="days">Days</label><input id="days" name="days" type="number" step="0.5" required /></div>
			{#if kind === 'carried'}
				{#key ly?.start}
					<div class="field"><label for="expiry">Use by</label><input id="expiry" name="expiry" type="date" value={ly?.carryExpiry} /></div>
				{/key}
			{/if}
			<div class="field"><label for="note">Note</label><input id="note" name="note" type="text" /></div>
			<div class="field"><button>Add</button></div>
		</form>
	{:else}
		<p class="muted">Add an employment first.</p>
	{/if}
</section>

{#if data.children.length}
	<section class="panel">
		<h2 style="margin-top:0">Parental leave already used</h2>
		<p class="small muted">Weeks of unpaid parental leave taken before you started using this planner, including with previous employers. They count towards the 18 weeks per child.</p>
		<FormMessage {form} name="prior" />
		{#each data.children as c (c.id)}
			<form method="POST" action="?/prior" class="row" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<input type="hidden" name="childId" value={c.id} />
				<div class="field" style="min-width: 8rem">{c.name}</div>
				<div class="field">
					<input aria-label={`Weeks used for ${c.name}`} name="weeks" type="number" step="0.1" min="0" max="18" value={data.prior.find((p) => p.childId === c.id)?.weeks ?? 0} /> weeks
				</div>
				<div class="field"><button class="secondary">Save</button></div>
			</form>
		{/each}
	</section>
{/if}
