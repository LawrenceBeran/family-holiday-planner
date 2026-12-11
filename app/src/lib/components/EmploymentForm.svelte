<script lang="ts">
	import { daysPerWeek, statutoryMinimumDays, weekdaysPattern, type Employment, type Pattern } from '@fhp/rules';
	import PatternEditor from './PatternEditor.svelte';
	import { DIVISION_LABEL } from '../format.ts';

	let { employment, today }: { employment: Employment | null; today: string } = $props();

	// svelte-ignore state_referenced_locally
	const e = employment;
	type TermRow = { key: number; from: string; allowanceDays: number; pattern: Pattern };
	let nextKey = 0;
	// svelte-ignore state_referenced_locally
	let terms = $state<TermRow[]>(
		(e?.terms ?? [{ from: today, allowanceDays: 25, pattern: weekdaysPattern(today) }]).map((t) => ({ key: nextKey++, ...t }))
	);
	let expiryKind = $state(e?.carryOverExpiry.kind ?? 'fixed');

	const companyText = (e?.companyDays ?? [])
		.map((c) => `${c.date ?? c.monthDay} | ${c.part} | ${c.deducted ? 'deducted' : 'free'} | ${c.title}`)
		.join('\n');
	const awardsText = (e?.serviceAwards ?? []).map((a) => `${a.afterYears} = ${a.extraDays}`).join('\n');

	function addTerm() {
		const last = terms[terms.length - 1];
		terms.push({ key: nextKey++, from: today, allowanceDays: last?.allowanceDays ?? 25, pattern: structuredClone($state.snapshot(last?.pattern) ?? weekdaysPattern(today)) });
	}
</script>

<input type="hidden" name="id" value={e?.id ?? ''} />
<input type="hidden" name="termCount" value={terms.length} />
<div class="row">
	<div class="field"><label for="employer">Employer</label><input id="employer" name="employer" type="text" value={e?.employer ?? ''} required /></div>
	<div class="field"><label for="startDate">Started</label><input id="startDate" name="startDate" type="date" value={e?.startDate ?? ''} required /></div>
	<div class="field"><label for="endDate">Left (optional)</label><input id="endDate" name="endDate" type="date" value={e?.endDate ?? ''} /></div>
	<div class="field">
		<label for="serviceStart">Continuous service from (optional)</label><input id="serviceStart" name="serviceStart" type="date" value={e?.serviceStart ?? ''} />
	</div>
</div>
<div class="row">
	<div class="field">
		<label for="leaveYearStart">Leave year starts (MM-DD)</label>
		<input id="leaveYearStart" name="leaveYearStart" type="text" value={e?.leaveYearStart ?? '01-01'} pattern="\d\d-\d\d" size="6" required />
	</div>
	<div class="field">
		<label for="bhd">Bank holidays from</label>
		<select id="bhd" name="bankHolidayDivision" value={e?.bankHolidayDivision ?? 'england-and-wales'}>
			{#each Object.entries(DIVISION_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}
		</select>
	</div>
	<div class="field">
		<label class="check"><input type="checkbox" name="bankHolidaysIncluded" checked={e?.bankHolidaysIncluded ?? false} /> Bank holidays come out of the allowance</label>
	</div>
</div>

<h3>Working pattern and allowance</h3>
<p class="small muted">Add a change when hours change part way through a year; the allowance is then worked out pro rata from that date.</p>
{#each terms as t, i (t.key)}
	<div class="term">
		<div class="row">
			<div class="field"><label for={`tf${i}`}>From</label><input id={`tf${i}`} name={`term_from_${i}`} type="date" bind:value={t.from} required /></div>
			<div class="field">
				<label for={`ta${i}`}>Allowance for a full leave year (days)</label>
				<input id={`ta${i}`} name={`term_allowance_${i}`} type="number" step="0.1" min="0" bind:value={t.allowanceDays} required />
			</div>
			<div class="field small muted">
				Statutory minimum for this pattern: {statutoryMinimumDays(t.pattern)} days ({daysPerWeek(t.pattern)} days a week x 5.6, max 28)
			</div>
			{#if terms.length > 1}
				<div class="field"><button type="button" class="link" onclick={() => terms.splice(i, 1)}>Remove this period</button></div>
			{/if}
		</div>
		<PatternEditor name={`term_pattern_${i}`} bind:value={t.pattern} label="Days worked" homeOption />
	</div>
{/each}
<button type="button" class="secondary" onclick={addTerm}>Add a change of hours</button>

<h3>Company days</h3>
<div class="field">
	<label for="companyDays">One per line: date or MM-DD | full, am or pm | free or deducted | name</label>
	<textarea id="companyDays" name="companyDays" rows="3" placeholder="12-24 | pm | free | Christmas Eve afternoon">{companyText}</textarea>
</div>

<h3>Carry-over and long service</h3>
<div class="row">
	<div class="field"><label for="carryCap">Max days carried over</label><input id="carryCap" name="carryOverCap" type="number" step="0.5" min="0" value={e?.carryOverCap ?? 5} /></div>
	<div class="field">
		<label for="ek">Carried days expire</label>
		<select id="ek" name="carryOverExpiryKind" bind:value={expiryKind}>
			<option value="fixed">On a fixed date</option>
			<option value="months">Months after the new year starts</option>
			<option value="none">At the end of the next leave year</option>
		</select>
	</div>
	{#if expiryKind === 'fixed'}
		<div class="field">
			<label for="emd">Use by (MM-DD)</label>
			<input id="emd" name="carryOverMonthDay" type="text" size="6" pattern="\d\d-\d\d" value={e?.carryOverExpiry.kind === 'fixed' ? e.carryOverExpiry.monthDay : '03-31'} />
		</div>
	{:else if expiryKind === 'months'}
		<div class="field">
			<label for="em">Months</label>
			<input id="em" name="carryOverMonths" type="number" min="1" max="24" value={e?.carryOverExpiry.kind === 'months' ? e.carryOverExpiry.months : 3} />
		</div>
	{/if}
</div>
<div class="field">
	<label for="awards">Service awards, one per line: years of service = extra days</label>
	<textarea id="awards" name="serviceAwards" rows="2" placeholder="5 = 1">{awardsText}</textarea>
</div>

<h3>Unpaid parental leave</h3>
<div class="row">
	<div class="field">
		<label class="check"><input type="checkbox" name="parentalWholeWeeks" checked={e?.parentalWholeWeeks ?? true} /> Whole weeks only (statutory default scheme)</label>
	</div>
	<div class="field">
		<label for="pcap">Weeks allowed per child per year</label>
		<input id="pcap" name="parentalWeeksPerYearCap" type="number" min="1" max="18" step="1" value={e?.parentalWeeksPerYearCap ?? 4} />
	</div>
</div>

<style>
	.term { border-left: 3px solid var(--line); padding-left: 0.8rem; margin-bottom: 0.8rem; }
</style>
