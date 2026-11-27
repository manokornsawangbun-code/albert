/**
 * Mod-Property Firestore Rules Adversarial Verification Spec ("Dirty Dozen")
 * Maps each adversarial payload from security_spec.md to the rule gate in firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Property Creation',
    targetPath: '/properties/prop_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isVerifiedUser() requires request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Admin Spoofing',
    targetPath: '/properties/prop_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Role Self-Escalation on Registration',
    targetPath: '/users/attacker_uid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "incoming().role == 'customer' && only isBootstrappedAdmin() can update role",
  },
  {
    id: 4,
    name: 'Customer Property Creation or Owner Spoofing',
    targetPath: '/properties/prop_2',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: '(isBootstrappedAdmin() || isAgent()) && incoming().ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Shadow Ghost Field Injection',
    targetPath: '/properties/prop_3',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isValidProperty() enforces keys().hasOnly([...])',
  },
  {
    id: 6,
    name: 'Cross-User PII Read',
    targetPath: '/users/victim_uid/private/info',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 7,
    name: 'Orphaned Inquiry Creation',
    targetPath: '/inquiries/inq_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'exists(/databases/$(database)/documents/properties/$(incoming().propertyId))',
  },
  {
    id: 8,
    name: 'Inquiry Seller Owner Mismatch',
    targetPath: '/inquiries/inq_2',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'get(.../properties/$(incoming().propertyId)).data.ownerId == incoming().propertyOwnerId',
  },
  {
    id: 9,
    name: 'Blanket Inquiry List Scraping',
    targetPath: '/inquiries',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'existing().buyerId == request.auth.uid || existing().propertyOwnerId == request.auth.uid || isBootstrappedAdmin()',
  },
  {
    id: 10,
    name: 'Immutable OwnerId / CreatedAt Tampering',
    targetPath: '/properties/prop_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt',
  },
  {
    id: 11,
    name: 'Client Timestamp Forgery',
    targetPath: '/properties/prop_4',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 12,
    name: 'Terminal State Bypass & Oversized Payload',
    targetPath: '/properties/prop_sold',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "existing().status != 'sold' && isValidProperty() size limits",
  },
];
