/** Shared validation for SXS file requests (used by the API route and the client). */
export const REC_RE = /^[a-z0-9]{5}-[a-z0-9]{5}$/;
/** Files are named "Lev6:Strain_N2.h5"; older single-resolution simulations have no "LevN:" prefix. */
export const FILE_RE = /^(Lev[1-9]:)?(Horizons\.h5|Strain_N2\.h5|metadata\.json)$/;
export const SXS_ID_RE = /^SXS:BBH:\d{4}$/;
/** Hosts a CaltechDATA download may redirect to (the signed object-store URL). */
export const ALLOWED_REDIRECT_HOSTS = [/^[a-z0-9-]+\.osn\.mghpcc\.org$/];
export const caltechFileUrl = (rec: string, file: string) =>
  `https://data.caltech.edu/api/records/${rec}/files/${encodeURIComponent(file)}/content`;
