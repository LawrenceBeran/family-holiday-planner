<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import PatternEditor from '#lib/components/PatternEditor.svelte';
	import { weekdaysPattern, type Enrolment } from '@fhp/rules';
	import { fmtDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	function blank(): Omit<Enrolment, 'id' | 'childId'> & { id: string } {
		return { id: '', schoolId: data.schools[0]?.id ?? '', from: data.today, to: null, attendance: weekdaysPattern() };
	}
	// One editable copy per enrolment plus a blank one for adding.
	// svelte-ignore state_referenced_locally
	let rows = $state(data.enrolments.map((e) => structuredClone(e)));
	// svelte-ignore state_referenced_locally
	let fresh = $state(blank());
	$effect(() => {
		rows = data.enrolments.map((e) => structuredClone(e));
		fresh = blank();
	});
	// svelte-ignore state_referenced_locally
	let noCover = $state(!!data.child.noCoverFrom);
	// svelte-ignore state_referenced_locally
	let canCover = $state(!!data.child.canCoverFrom);
	// svelte-ignore state_referenced_locally
	let noCoverFrom = $state(data.child.noCoverFrom ?? data.today);
	$effect(() => {
		noCover = !!data.child.noCoverFrom;
		canCover = !!data.child.canCoverFrom;
		noCoverFrom = data.child.noCoverFrom ?? data.today;
	});
	// Looking after siblings needs the child to be fine at home alone first.
	$effect(() => {
		if (!noCover) canCover = false;
	});
	const schoolName = (id: string) => data.schools.find((s) => s.id === id)?.name ?? 'Unknown school';
</script>

<p><a href="/setup">Setup</a></p>
<h1><span class="dot" style:background={data.child.colour}></span>{data.child.name}</h1>

<section class="panel">
	<FormMessage {form} name="child" />
	<form method="POST" action="?/save" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="row">
			<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" value={data.child.name} required /></div>
			<div class="field"><label for="dob">Date of birth</label><input id="dob" name="dateOfBirth" type="date" value={data.child.dateOfBirth} max={data.today} required /></div>
			<div class="field"><label for="colour">Colour</label><input id="colour" name="colour" type="color" value={data.child.colour} /></div>
		</div>
		<div class="field">
			<label class="check"><input type="checkbox" name="disabilityAward" checked={data.child.disabilityAward} /> Gets DLA, PIP or AFIP (parental leave can then be taken in days)</label>
		</div>
		<p class="small muted">Parental leave for {data.child.name} can be taken until {fmtDate(data.parentalEnds)}.</p>
		<h3>Cover</h3>
		<div class="row">
			<div class="field">
				<label class="check"><input type="checkbox" name="noCover" bind:checked={noCover} /> Can be at home without an adult</label>
			</div>
			{#if noCover}<div class="field"><label for="ncf">From</label><input id="ncf" name="noCoverFrom" type="date" bind:value={noCoverFrom} min={data.child.dateOfBirth} /></div>{/if}
		</div>
		<div class="row">
			<div class="field">
				<label class="check"><input type="checkbox" name="canCover" bind:checked={canCover} disabled={!noCover} /> Can look after brothers and sisters</label>
			</div>
			{#if canCover && noCover}<div class="field"><label for="ccf">From</label><input id="ccf" name="canCoverFrom" type="date" value={data.child.canCoverFrom ?? noCoverFrom} min={noCoverFrom} /></div>{/if}
		</div>
		<p class="small muted">
			From the first date, school holidays no longer show as gaps for {data.child.name}. From the second (which needs the first), {data.child.name} counts as cover for the others on days they are at home.
			There is no legal age for leaving a child at home alone in England; it is the parents' judgement
			(<a href="https://www.gov.uk/law-on-leaving-your-child-home-alone" target="_blank" rel="noreferrer">GOV.UK</a>).
		</p>
		<button>Save</button>
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">School</h2>
	<p class="small muted">Set when {data.child.name} goes to each school and which days they attend. A day or half day they do not attend counts as needing cover.</p>
	<p class="small muted">
		Changing school: give the old school an end date (its last day of term) and add the new school from its first day of term.
		Weekdays in between, such as the summer holiday, count as needing cover.
	</p>
	<FormMessage {form} name="enrol" />
	{#if !data.schools.length}
		<p>Add a school on the <a href="/schools">Schools</a> page first.</p>
	{:else}
		{#each rows as e, i (e.id)}
			<form method="POST" action="?/enrol" class="enrol" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<h3>{schoolName(e.schoolId)}, from {fmtDate(e.from, false)}{e.to ? ` to ${fmtDate(e.to, false)}` : ''}</h3>
				<input type="hidden" name="id" value={e.id} />
				<div class="row">
					<div class="field">
						<label for={`s${i}`}>School</label>
						<select id={`s${i}`} name="schoolId" bind:value={e.schoolId}>{#each data.schools as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
					</div>
					<div class="field"><label for={`f${i}`}>From</label><input id={`f${i}`} name="from" type="date" bind:value={e.from} required /></div>
					<div class="field"><label for={`t${i}`}>To (optional)</label><input id={`t${i}`} name="to" type="date" value={e.to ?? ''} /></div>
				</div>
				<PatternEditor name="attendance" bind:value={e.attendance} label="Days at school" />
				<button>Save</button>
				<button class="danger" formaction="?/unenrol">Remove</button>
			</form>
		{/each}
		<form method="POST" action="?/enrol" class="enrol" use:enhance>
			<h3>Add a school</h3>
			<div class="row">
				<div class="field">
					<label for="sn">School</label>
					<select id="sn" name="schoolId" bind:value={fresh.schoolId}>{#each data.schools as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
				</div>
				<div class="field"><label for="fn">From</label><input id="fn" name="from" type="date" bind:value={fresh.from} required /></div>
				<div class="field"><label for="tn">To (optional)</label><input id="tn" name="to" type="date" /></div>
			</div>
			<PatternEditor name="attendance" bind:value={fresh.attendance} label="Days at school" />
			<button>Add</button>
		</form>
	{/if}
</section>

<style>
	.enrol { border-top: 1px solid var(--line); padding-top: 0.6rem; margin-top: 0.6rem; }
</style>
