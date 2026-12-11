<script lang="ts">
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
	const next = $derived(page.url.searchParams.get('next') ?? '/');
</script>

<div class="panel" style="max-width: 360px; margin: 4rem auto;">
	<h1>Family Holiday Planner</h1>
	{#if form?.error}<p class="msg error">{form.error}</p>{/if}
	<form method="POST" action={`?/login&next=${encodeURIComponent(next)}`}>
		<div class="field">
			<label for="password">Password</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="password" name="password" type="password" autocomplete="current-password" autofocus required style="width: 100%" />
		</div>
		<button>Sign in</button>
	</form>
</div>
