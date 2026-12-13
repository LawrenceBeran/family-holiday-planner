<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { DIVISION_LABEL, fmtDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const jobsFor = (id: string) => data.employments.filter((e) => e.personId === id && !e.endDate).map((e) => e.employer);
	const schoolFor = (id: string) =>
		data.enrolments
			.filter((e) => e.childId === id && !e.to)
			.map((e) => data.schools.find((s) => s.id === e.schoolId)?.name)
			.filter(Boolean);
	const confirmDelete = (name: string) => (e: SubmitEvent) => {
		if (!confirm(`Remove ${name} and everything linked to them?`)) e.preventDefault();
	};
</script>

<h1>Setup</h1>

<div class="grid2">
	<section class="panel">
		<h2 style="margin-top:0">Household</h2>
		<FormMessage {form} name="household" />
		<form method="POST" action="?/household" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="field">
				<label for="hname">Name</label>
				<input id="hname" name="name" type="text" value={data.name} required />
			</div>
			<div class="field">
				<label for="division">Nation (sets school bank holidays)</label>
				<select id="division" name="division" value={data.division}>
					{#each Object.entries(DIVISION_LABEL) as [v, t] (v)}<option value={v}>{t}</option>{/each}
				</select>
			</div>
			<div class="field">
				<label class="check"><input type="checkbox" name="homeWorkingCovers" checked={data.homeWorkingCovers} /> An adult working from home counts as cover</label>
			</div>
			<button>Save</button>
		</form>
	</section>

	<section class="panel">
		<h2 style="margin-top:0">Bank holidays</h2>
		<FormMessage {form} name="bh" />
		<p class="small">{data.bankHolidaySource ?? 'Not loaded yet.'}</p>
		<p class="small muted">
			{DIVISION_LABEL[data.division]}: {data.bankHolidayYears.map(([y, n]) => `${y} (${n})`).join(', ')}. The app refreshes from
			<a href="https://www.gov.uk/bank-holidays">GOV.UK</a> weekly.
		</p>
		{#if data.bankHolidayError}<p class="small muted">Last fetch problem: {data.bankHolidayError}</p>{/if}
		<form method="POST" action="?/refreshBankHolidays" use:enhance><button class="secondary">Fetch now</button></form>
	</section>
</div>

<section class="panel">
	<h2 style="margin-top:0">People</h2>
	<FormMessage {form} name="people" />
	<div class="grid2">
		<div>
			<h3>Adults</h3>
			<table>
				<tbody>
					{#each data.adults as a (a.id)}
						<tr>
							<td><span class="dot" style:background={a.colour}></span><a href={`/setup/adult/${a.id}`}>{a.name}</a></td>
							<td class="muted small">{jobsFor(a.id).join(', ') || 'No employment set'}</td>
							<td>
								<form method="POST" action="?/deletePerson" class="inline" onsubmit={confirmDelete(a.name)} use:enhance>
									<input type="hidden" name="id" value={a.id} /><button class="link">Remove</button>
								</form>
							</td>
						</tr>
					{:else}
						<tr><td class="muted">No adults yet.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div>
			<h3>Children</h3>
			<table>
				<tbody>
					{#each data.children as c (c.id)}
						<tr>
							<td><span class="dot" style:background={c.colour}></span><a href={`/setup/child/${c.id}`}>{c.name}</a></td>
							<td class="muted small">Born {fmtDate(c.dateOfBirth, false)}. {schoolFor(c.id).join(', ') || 'No school set'}</td>
							<td>
								<form method="POST" action="?/deletePerson" class="inline" onsubmit={confirmDelete(c.name)} use:enhance>
									<input type="hidden" name="id" value={c.id} /><button class="link">Remove</button>
								</form>
							</td>
						</tr>
					{:else}
						<tr><td class="muted">No children yet.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
	<h3>Add someone</h3>
	<form method="POST" action="?/addPerson" class="row">
		<div class="field">
			<label for="role">Role</label>
			<select id="role" name="role"><option value="adult">Adult</option><option value="child">Child</option></select>
		</div>
		<div class="field"><label for="pname">Name</label><input id="pname" name="name" type="text" required /></div>
		<div class="field"><label for="dob">Date of birth (children)</label><input id="dob" name="dateOfBirth" type="date" max={data.today} /></div>
		<div class="field"><button>Add</button></div>
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">Saved cover</h2>
	<p class="small muted">Grandparents, holiday clubs, childminders and friends who can look after the children. Pick them on the School cover page.</p>
	<FormMessage {form} name="cover" />
	<table>
		<tbody>
			{#each data.coverPeople as c (c.id)}
				<tr>
					<td>{c.name}</td>
					<td class="muted small">{c.notes ?? ''}</td>
					<td>
						<form method="POST" action="?/deleteCoverPerson" class="inline" use:enhance>
							<input type="hidden" name="id" value={c.id} /><button class="link">Remove</button>
						</form>
					</td>
				</tr>
			{:else}
				<tr><td class="muted">None saved yet.</td></tr>
			{/each}
		</tbody>
	</table>
	<form method="POST" action="?/addCoverPerson" class="row" style="margin-top: 0.6rem" use:enhance>
		<div class="field"><label for="cname">Name</label><input id="cname" name="name" type="text" required /></div>
		<div class="field"><label for="cnotes">Notes</label><input id="cnotes" name="notes" type="text" /></div>
		<div class="field"><button>Add</button></div>
	</form>
</section>

<section class="panel">
	<h2 style="margin-top:0">Backup and restore</h2>
	<FormMessage {form} name="backup" />
	<p class="small">
		A backup is one file holding everything: household settings, people, patterns, bookings, schools, terms and cover. Use it to keep a copy, or to move
		your data to another install, such as from a test copy to your server.
	</p>
	<p><a class="button secondary" href="/setup/backup" data-sveltekit-reload download>Download backup</a></p>
	<form method="POST" action="?/restore" enctype="multipart/form-data" class="row">
		<div class="field"><label for="rfile">Restore from a backup file</label><input id="rfile" name="file" type="file" accept=".db,.sqlite,.sqlite3" required /></div>
		<div class="field">
			<label><input type="checkbox" name="confirm" required /> Replace all current data</label>
		</div>
		<div class="field"><button>Restore</button></div>
	</form>
	<p class="small muted">
		Restoring replaces everything here. The data it replaces is saved first as a file in the data folder. The
		year planner's weekday alignment is kept per browser, not in the backup.
	</p>
</section>
