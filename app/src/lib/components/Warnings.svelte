<script lang="ts">
	import type { RuleWarning } from '@fhp/rules';
	import { prettyDates } from '../format.ts';
	let { warnings, empty = 'No warnings.' }: { warnings: RuleWarning[]; empty?: string } = $props();
	const LABEL = { error: 'Problem', warning: 'Check', info: 'Note' } as const;
</script>

{#if warnings.length}
	<ul class="warnings">
		{#each warnings as w, i (i)}
			<li><span class="badge {w.severity}">{LABEL[w.severity]}</span> {prettyDates(w.message)}</li>
		{/each}
	</ul>
{:else}
	<p class="muted">{empty}</p>
{/if}

<style>
	.warnings { list-style: none; padding: 0; margin: 0; }
	.warnings li { padding: 0.35rem 0; border-bottom: 1px solid var(--line); }
</style>
