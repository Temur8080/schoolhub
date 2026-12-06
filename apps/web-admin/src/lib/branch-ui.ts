export type BranchLike = {
    id: string;
    name: string;
};
export function isOrgWideRole(role?: string | null): boolean {
    return role === 'DIRECTOR'
        || role === 'MODERATOR'
        || role === 'SUPER_ADMIN'
        || role === 'SUPPORT';
}
export function hasMultipleBranches(branches: readonly unknown[]): boolean {
    return branches.length > 1;
}
export function shouldShowBranchFilter(role: string | undefined | null, branches: readonly unknown[]): boolean {
    return isOrgWideRole(role) && hasMultipleBranches(branches);
}
export function shouldShowGlobalBranchSelector(role: string | undefined | null, branches: readonly unknown[]): boolean {
    return isOrgWideRole(role) && hasMultipleBranches(branches);
}
export function shouldShowBranchColumn(branches: readonly unknown[]): boolean {
    return hasMultipleBranches(branches);
}
export function soleBranchId(branches: readonly BranchLike[]): string {
    return branches.length === 1 ? branches[0].id : '';
}
export function soleBranchName(branches: readonly BranchLike[]): string {
    return branches.length === 1 ? branches[0].name : '';
}
