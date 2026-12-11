<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import Warnings from '#lib/components/Warnings.svelte';
	import { STATUS_LABEL, TYPE_LABEL, fmtDate, fmtMinus, fmtNum, fmtRange } from '#lib/format.ts';
	import { addDays } from '@fhp/rules';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let carryDays = $state<Record<string, number>>({});
	const pct = (n: number, total: number) => `${Math.max(0, Math.min(100, (n / Math.max(total, 0.0001)) * 100))}%`;
	const setup = $derived(data.setupNeeded);
</script>

<h1>Dashboard</h1>

{#if setup.adults || setup.children || setup.schools || setup.enrolments}
	<section class="panel">
		<h2 style="margin-top:0">Getting started</h2>
		<ol>
			<li class:done={!setup.adults}>Add each adult and their employment on <a href="/setup">Setup</a>.</li>
			<li class:done={!setup.children}>Add each child with their date of birth on <a href="/setup">Setup</a>.</li>
			<li class:done={!setup.schools}>Add each school and its term dates on <a href="/schools">Schools</a>.</li>
			<li class:done={!setup.enrolments}>Link each child to their school from their page under <a href="/setup">Setup</a>.</li>
			<li>Book leave on the <a href="/planner">Year planner</a> or <a href="/bookings">Leave</a> page, then check <a href="/cover">School cover</a>.</li>
		</ol>
	</section>
{/if}

<FormMessage {form} name="carry" />
{#each data.carryOffers as o (o.personId)}
	{@const days = carryDays[o.personId] ?? o.suggested}
	<section class="panel carry">
		<h2 style="margin-top:0">Carry over {o.name}'s unused leave?</h2>
		<p>
			{o.name} had {fmtNum(o.remaining)} day{o.remaining === 1 ? '' : 's'} left in the leave year that ended {fmtDate(o.fromYear.end, false)}.
			Up to {fmtNum(o.cap)} can usually be carried into this year, to be used by {fmtDate(o.expiry, false)}.
		</p>
		<form method="POST" action="?/carryOver" class="row" use:enhance>
			<input type="hidden" name="personId" value={o.personId} />
			<div class="field">
				<label for={`carry-${o.personId}`}>Days to carry over</label>
				<input id={`carry-${o.personId}`} name="days" type="number" min="0.5" max={o.remaining} step="0.5" value={days} oninput={(e) => (carryDays[o.personId] = Number(e.currentTarget.value))} />
			</div>
			<div class="field"><button>Carry over</button></div>
		</form>
		<form method="POST" action="?/dismissCarry" use:enhance>
			<input type="hidden" name="personId" value={o.personId} /><button class="link">Not this year</button>
		</form>
		{#if days > o.cap}<p class="small warn-text">That is above the usual cap of {fmtNum(o.cap)}. Only carry more if the employer has agreed it.</p>{/if}
	</section>
{/each}

<div class="grid2">
	{#each data.positions as p (p.personId)}
		<section class="panel">
			<h2 style="margin-top:0"><span class="dot" style:background={p.colour}></span>{p.name}</h2>
			{#if !p.employment || !p.summary}
				<p class="muted">No employment set up. <a href={`/setup/adult/${p.personId}`}>Add one</a>.</p>
			{:else}
				{@const s = p.summary}
				<p class="small muted">
					{p.employment.employer}, leave year {fmtDate(s.year.start, false)} to {fmtDate(s.year.end, false)}.
					<a href={`?at=${addDays(s.year.start, -1)}`}>Previous year</a> | <a href={`?at=${addDays(s.year.end, 1)}`}>Next year</a>
					{#if data.at !== data.today}| <a href="/">Today</a>{/if}
				</p>
				<div class="bar" title="Taken, booked ahead, remaining">
					<span style:width={pct(s.taken + s.bankHolidayDays + s.companyDayDays, s.total)} style:background={p.colour}></span>
					<span style:width={pct(s.booked - s.taken, s.total)} style:background={p.colour} style:opacity="0.45"></span>
				</div>
				<div class="stat"><span>Allowance</span><strong>{fmtNum(s.entitlement + s.serviceAward)}</strong></div>
				{#if s.carried}<div class="stat"><span>Carried forward</span><strong>{fmtNum(s.carried)}</strong></div>{/if}
				{#if s.bought}<div class="stat"><span>Bought (flexible)</span><strong>{fmtNum(s.bought)}</strong></div>{/if}
				{#if s.lieu}<div class="stat"><span>Days in lieu</span><strong>{fmtNum(s.lieu)}</strong></div>{/if}
				{#if s.manual}<div class="stat"><span>Adjustments</span><strong>{fmtNum(s.manual)}</strong></div>{/if}
				{#if s.bankHolidayDays}<div class="stat"><span>Bank holidays deducted</span><strong>{fmtMinus(s.bankHolidayDays)}</strong></div>{/if}
				{#if s.companyDayDays}<div class="stat"><span>Company days deducted</span><strong>{fmtMinus(s.companyDayDays)}</strong></div>{/if}
				<div class="stat"><span>Taken so far</span><strong>{fmtMinus(s.taken)}</strong></div>
				<div class="stat"><span>Booked ahead</span><strong>{fmtMinus(s.booked - s.taken)}</strong></div>
				{#if s.carriedExpired}<div class="stat"><span>Carried days lost</span><strong>{fmtMinus(s.carriedExpired)}</strong></div>{/if}
				<div class="stat"><span><strong>Left to plan</strong></span><strong class:neg={s.remaining < 0}>{fmtNum(s.remaining)}</strong></div>
				{#each s.carriedBuckets.filter((b) => !b.expired && b.unused > 0) as b (b.adjustmentId)}
					<p class="small"><span class="badge warning">Carry-over</span> {fmtNum(b.unused)} carried days still to book by {fmtDate(b.expiry)}.</p>
				{/each}
				<p class="small"><a href={`/setup/adult/${p.personId}#adjustments`}>Add carried forward or bought days</a></p>
				{#if s.bookedByStatus.planned}
					<p class="small muted">{fmtNum(s.bookedByStatus.planned)} of the booked days are still only planned.</p>
				{/if}
			{/if}
			{#if p.parental.length}
				<h3>Unpaid parental leave</h3>
				<table>
					<thead><tr><th>Child</th><th class="num">Used of 18</th><th class="num">This child-year</th><th>Until</th></tr></thead>
					<tbody>
						{#each p.parental as ps (ps.childId)}
							<tr>
								<td>{ps.childName}</td>
								<td class="num">{fmtNum(ps.usedWeeks)} weeks</td>
								<td class="num">{fmtNum(ps.currentChildYear.weeks)} of {ps.yearCap}</td>
								<td class="small">{fmtDate(ps.entitlementEnds, false)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	{/each}
</div>

<div class="grid2">
	<section class="panel">
		<h2 style="margin-top:0">School cover, next 6 months</h2>
		{#if data.coverTotals.days === 0}
			<p class="muted">No school holidays entered up to {fmtDate(data.coverTotals.horizon, false)}.</p>
		{:else}
			<p>
				{data.coverTotals.days} weekdays with a child out of school:
				<span class="badge gap">{data.coverTotals.gap} with nobody home</span>
				<span class="badge partial">{data.coverTotals.partial} partly covered</span>
			</p>
			<table>
				<tbody>
					{#each data.gaps as g (g.start)}
						<tr>
							<td>{fmtRange(g.start, g.end)}</td>
							<td class="num">{g.days} day{g.days === 1 ? '' : 's'}</td>
							<td><span class="badge {g.status}">{g.status === 'gap' ? 'Gap' : 'Partly covered'}</span></td>
						</tr>
					{:else}
						<tr><td class="muted">Every closure day is covered.</td></tr>
					{/each}
				</tbody>
			</table>
			<p><a href="/cover">Fill gaps</a></p>
		{/if}
	</section>
	<section class="panel">
		<h2 style="margin-top:0">Checks</h2>
		<Warnings warnings={data.warnings} empty="Nothing needs attention." />
	</section>
</div>

<section class="panel">
	<h2 style="margin-top:0">Leave in the next 90 days</h2>
	<table>
		<tbody>
			{#each data.upcoming as b (b.id)}
				<tr>
					<td>{b.personName}</td>
					<td>{TYPE_LABEL[b.type]}{b.childName ? ` (${b.childName})` : ''}</td>
					<td>{fmtRange(b.start, b.end)}</td>
					<td><span class="badge">{STATUS_LABEL[b.status]}</span></td>
				</tr>
			{:else}
				<tr><td class="muted">Nothing booked.</td></tr>
			{/each}
		</tbody>
	</table>
</section>

<style>
	.carry { border-left: 4px solid #e0a526; }
	.warn-text { color: #8a5a00; }
	li.done { text-decoration: line-through; color: var(--muted); }
	.neg { color: var(--gap); }
</style>
