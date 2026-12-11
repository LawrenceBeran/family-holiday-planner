<script lang="ts">
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { fmtDate } from '#lib/format.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<h1>Schools</h1>
<section class="panel">
	<p class="small muted">Each school has its own term dates, holidays and INSET days. Children at different schools each follow their own.</p>
	<table>
		<thead><tr><th>School</th><th>Children</th><th class="num">Terms</th><th class="num">Other days off</th><th>Dates entered up to</th></tr></thead>
		<tbody>
			{#each data.schools as s (s.id)}
				<tr>
					<td><a href={`/schools/${s.id}`}>{s.name}</a></td>
					<td>{s.children.join(', ')}</td>
					<td class="num">{s.terms}</td>
					<td class="num">{s.closures}</td>
					<td>{s.knownTo ? fmtDate(s.knownTo, false) : 'None yet'}</td>
				</tr>
			{:else}
				<tr><td colspan="5" class="muted">No schools yet.</td></tr>
			{/each}
		</tbody>
	</table>
	<h2>Add a school</h2>
	<FormMessage {form} name="school" />
	<form method="POST" action="?/add" class="row">
		<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" required /></div>
		<div class="field"><label for="url">Term dates web page (optional)</label><input id="url" name="url" type="url" size="40" /></div>
		<div class="field"><button>Add</button></div>
	</form>
</section>
