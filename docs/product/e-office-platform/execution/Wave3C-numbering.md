# Wave 3C · M3.02 · Numbering and classification

Base 101d17d. Number allocation keeps the existing numbering API and tenant-scoped rules. PostgreSQL locks the rule row inside the transaction before applying yearly reset or increment, so concurrent allocations cannot reuse a number. Existing document creation, type configuration, and pattern tokens remain unchanged.

This slice does not change archive, revisions, signing, classification policy, or deployment. Acceptance is focused on tenant isolation, sequential allocation, yearly reset and concurrent safety in PostgreSQL.
