# CIRCLE CHAT Security Specification

## Data Invariants
1. Public user profiles (`/users_public/{userId}`) contain zero PII (`email` is isolated to `/users_private/{userId}`).
2. Usernames (`/usernames/{username}`) are unique lowercase identifiers (`^[a-z0-9_]{3,20}$`) bound to the owner's `uid`.
3. A user cannot send a friend request to themselves (`fromUid != toUid`).
4. Duplicate friend requests between two users are blocked by enforcing a canonical pair document ID (`minUid_maxUid`) and checking that the users are not already friends.
5. Accepting a friend request must atomically consume the pending `/friend_requests/{pairId}` document (`!existsAfter(...)`) while creating both directional `/users_public/{uid}/friends/{otherUid}` documents.
6. Conversations (`/conversations/{conversationId}`) are strictly bounded to 2 accepted friends, and messages can only be created or read by those 2 participants.

## Dirty Dozen Adversarial Payloads
1. Self friend request (`fromUid === toUid`) -> `PERMISSION_DENIED`
2. Spoofed friend request (`fromUid !== request.auth.uid`) -> `PERMISSION_DENIED`
3. Duplicate or non-canonical `requestId` -> `PERMISSION_DENIED`
4. Friend request to non-existent user (`!exists(users_public/toUid)`) -> `PERMISSION_DENIED`
5. Shadow field injection on `users_public` (`isAdmin: true` or `email`) -> `PERMISSION_DENIED`
6. Reading another user's `/users_private/{otherUid}` email -> `PERMISSION_DENIED`
7. Directly creating a friend link without an existing pending request -> `PERMISSION_DENIED`
8. Sender accepting their own outgoing friend request (creating friend link without being `toUid`) -> `PERMISSION_DENIED`
9. Creating a conversation with 3 participants or non-friend participants -> `PERMISSION_DENIED`
10. Third party reading or listing messages in a private conversation -> `PERMISSION_DENIED`
11. Unauthenticated or unverified write attempt -> `PERMISSION_DENIED`
12. Oversized text payload (`> 2000` chars) or client-forged `createdAt` timestamp -> `PERMISSION_DENIED`
