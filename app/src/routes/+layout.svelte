<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const nav = [
		{ href: '/', label: 'Dashboard' },
		{ href: '/planner', label: 'Year planner' },
		{ href: '/cover', label: 'School cover' },
		{ href: '/bookings', label: 'Leave' },
		{ href: '/events', label: 'Events' },
		{ href: '/schools', label: 'Schools' },
		{ href: '/setup', label: 'Setup' }
	];
	const active = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));
</script>

<svelte:head>
	<title>{data.householdName} - Holiday planner</title>
</svelte:head>

{#if data.authenticated}
	<header>
		<div class="brand">{data.householdName}</div>
		<nav>
			{#each nav as item (item.href)}
				<a href={item.href} class:active={active(item.href)}>{item.label}</a>
			{/each}
		</nav>
		<div class="right">
			{#if data.passwordRequired}
				<form method="POST" action="/login?/logout"><button class="link">Sign out</button></form>
			{:else}
				<span class="small warn" title="Set APP_PASSWORD to require a password">No password set</span>
			{/if}
		</div>
	</header>
{/if}

<main>
	{@render children()}
	<p class="disclaimer">
		The planner applies UK statutory defaults. Employment contracts and workplace agreements can override them. It is not legal advice.
		<br /><span title={`Commit ${__APP_COMMIT__}, built ${__APP_BUILT__}`}>Version {__APP_VERSION__} ({__APP_COMMIT__}, built {__APP_BUILT__})</span>
	</p>
</main>

<style>
	header {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		padding: 0 1.5rem;
		background: #1f4f52;
		color: #fff;
		height: 3.2rem;
	}
	.brand { font-weight: 700; }
	nav { display: flex; gap: 0.2rem; flex: 1; }
	nav a { color: #d7eceb; text-decoration: none; padding: 0.4rem 0.7rem; border-radius: 5px; }
	nav a.active, nav a:hover { background: #2f6f73; color: #fff; }
	.right :global(button.link) { color: #d7eceb; }
	.warn { color: #f4c95d; }
</style>
