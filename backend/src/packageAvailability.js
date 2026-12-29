export function getUpstreamPackageId(pkg) {
  return String(pkg?.packageId ?? pkg?.package_id ?? pkg?.id ?? '').trim();
}

export function filterAvailablePackages(retailPackages, upstreamPackageIds) {
  const availableIds = upstreamPackageIds instanceof Set
    ? upstreamPackageIds
    : new Set((upstreamPackageIds || []).map((pkg) => getUpstreamPackageId(pkg)).filter(Boolean));
  return (Array.isArray(retailPackages) ? retailPackages : [])
    .filter((pkg) => pkg?.active && availableIds.has(String(pkg.packageId || '')));
}
