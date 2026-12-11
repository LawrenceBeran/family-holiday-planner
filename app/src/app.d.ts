// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			authenticated: boolean;
		}
	}
	/** Set at build time in vite.config.ts. */
	const __APP_VERSION__: string;
	const __APP_COMMIT__: string;
	const __APP_BUILT__: string;
}

export {};
