import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAvailablePackages, getUpstreamPackageId } from '../src/packageAvailability.js';

test('only returns active shop packages present in the upstream list', () => {
  const local = [
    { packageId: 'trial', active: true },
    { packageId: '3_month', active: true },
    { packageId: 'hidden', active: false },
  ];
  const upstream = [{ packageId: 'trial' }, { packageId: 'hidden' }, { packageId: 'other' }];

  assert.deepEqual(filterAvailablePackages(local, upstream), [local[0]]);
});

test('matches upstream snake_case and id fields without exposing unknown ids', () => {
  const local = [
    { packageId: 'six_month', active: true },
    { packageId: 'lifetime', active: true },
  ];

  assert.equal(getUpstreamPackageId({ package_id: 'six_month' }), 'six_month');
  assert.deepEqual(filterAvailablePackages(local, [{ id: 'six_month' }]), [local[0]]);
});

test('an empty or malformed upstream package response fails closed', () => {
  const local = [{ packageId: 'trial', active: true }];

  assert.deepEqual(filterAvailablePackages(local, []), []);
  assert.deepEqual(filterAvailablePackages(local, null), []);
  assert.deepEqual(filterAvailablePackages(null, [{ packageId: 'trial' }]), []);
});

