<script lang="ts">
	let { form, name }: { form: { form?: string; error?: string; ok?: boolean; message?: string } | null | undefined; name: string } = $props();
</script>

{#if form?.form === name}
	{#if form.error}
		<p class="msg error">{form.error}</p>
	{:else if form.message}
		<p class="msg ok">{form.message}</p>
	{/if}
{/if}
