/**
 * Homebrew keeps each version in its own folder and deletes the old one on upgrade, so a saved
 * path like /opt/homebrew/Cellar/owlery/0.1.1/... would stop working. /opt/homebrew/opt/owlery
 * always points at the current version.
 */
export const stablePath = (path) => path.replace(/\/Cellar\/owlery\/[^/]+\//, '/opt/owlery/');
