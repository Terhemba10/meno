/** The page is older than the server: Meno was updated while this tab was open, so the server refused the button press. */
export const isOldPage = (e: unknown) => e instanceof Error && (e.name === "UnrecognizedActionError" || /Server Action .*(was not found|not found on the server)|Failed to find Server Action/i.test(e.message));
