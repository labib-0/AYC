import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAddressLabel,
  findDuplicateLabel,
  addressService,
  AddressFormData,
} from "../src/lib/services/address.service";
import {
  notify,
  setFlashToast,
  consumeFlashToast,
  peekFlashToast,
  FLASH_TOAST_EVENT_NAME,
  FLASH_TOAST_STORAGE_KEY,
} from "../src/lib/flash-toast";
import { UserAddress } from "../src/types/api";

describe("Customer Address Entity Uniqueness & Global Notifications", () => {
  const sampleAddresses: UserAddress[] = [
    {
      id: "addr_1",
      user_id: "user_101",
      label: "Office",
      name: "Marcus Vance",
      contact_name: "Marcus Vance",
      company_name: "Vance Retail Ltd",
      email: "marcus@example.com",
      phone: "+1 555 123 4567",
      address_line_1: "100 Commercial Rd",
      city: "London",
      postal_code: "E1 6AN",
      country_code: "GB",
      is_default: true,
    },
    {
      id: "addr_2",
      user_id: "user_101",
      label: "Warehouse",
      name: "Logistics Team",
      contact_name: "Logistics Team",
      address_line_1: "50 Industrial Estate",
      city: "Manchester",
      postal_code: "M1 1AA",
      country_code: "GB",
      is_default: false,
    },
  ];

  it("1. normalizeAddressLabel correctly lowercases, trims, and collapses whitespace", () => {
    assert.equal(normalizeAddressLabel("Office"), "office");
    assert.equal(normalizeAddressLabel("  OFFICE  "), "office");
    assert.equal(normalizeAddressLabel("Distribution   Center"), "distribution center");
    assert.equal(normalizeAddressLabel(null), "");
    assert.equal(normalizeAddressLabel(undefined), "");
  });

  it("2. findDuplicateLabel detects identical, case-varied, and whitespace-padded duplicate entity labels", () => {
    // Exact match
    const match1 = findDuplicateLabel(sampleAddresses, "Office");
    assert.ok(match1);
    assert.equal(match1.id, "addr_1");

    // Case variation
    const match2 = findDuplicateLabel(sampleAddresses, "office");
    assert.ok(match2);
    assert.equal(match2.id, "addr_1");

    // Whitespace padding and uppercase
    const match3 = findDuplicateLabel(sampleAddresses, "   OFFICE   ");
    assert.ok(match3);
    assert.equal(match3.id, "addr_1");

    // Warehouse duplicate
    const match4 = findDuplicateLabel(sampleAddresses, "warehouse");
    assert.ok(match4);
    assert.equal(match4.id, "addr_2");
  });

  it("3. findDuplicateLabel allows new unique entity labels", () => {
    assert.equal(findDuplicateLabel(sampleAddresses, "Store"), null);
    assert.equal(findDuplicateLabel(sampleAddresses, "Main Distribution"), null);
    assert.equal(findDuplicateLabel(sampleAddresses, "Bonded Warehouse"), null);
  });

  it("4. findDuplicateLabel excludes the current address when editing", () => {
    // When editing addr_1, keeping label "Office" should NOT be flagged as duplicate
    const selfCheck = findDuplicateLabel(sampleAddresses, "Office", "addr_1");
    assert.equal(selfCheck, null);

    // But if editing addr_2 and trying to rename to "Office", it MUST detect collision with addr_1
    const conflictCheck = findDuplicateLabel(sampleAddresses, "Office", "addr_2");
    assert.ok(conflictCheck);
    assert.equal(conflictCheck.id, "addr_1");
  });

  it("5. addressService.saveAddress throws DUPLICATE_ADDRESS_ENTITY on duplicate entity name", async () => {
    const testUserId = `test_user_${Date.now()}`;

    // Create initial "Office" address
    const initialForm: AddressFormData = {
      label: "Office",
      name: "John Doe",
      email: "john@example.com",
      phone: "+1 555 9999",
      address_line_1: "123 Main Street",
      city: "New York",
      postal_code: "10001",
      country_code: "US",
      is_default: true,
    };
    await addressService.saveAddress(testUserId, initialForm);

    // Attempt second address with case variation "office" and different street
    const duplicateForm: AddressFormData = {
      label: "  office  ",
      name: "John Secondary",
      email: "john@example.com",
      phone: "+1 555 9999",
      address_line_1: "456 Different Ave",
      city: "New York",
      postal_code: "10002",
      country_code: "US",
      is_default: false,
    };

    let caughtError: any = null;
    try {
      await addressService.saveAddress(testUserId, duplicateForm);
    } catch (err: any) {
      caughtError = err;
    }

    assert.ok(caughtError, "Should have thrown a duplicate label error");
    assert.equal(caughtError.code, "DUPLICATE_ADDRESS_ENTITY");
    assert.ok(caughtError.message.includes("You already have an address with the entity name"));
  });

  it("6. addressService.saveAddress allows different users to have the same entity label", async () => {
    const userA = `user_a_${Date.now()}`;
    const userB = `user_b_${Date.now()}`;

    const formA: AddressFormData = {
      label: "Office",
      name: "User A",
      email: "a@example.com",
      phone: "+1 555 1111",
      address_line_1: "100 A Street",
      city: "New York",
      postal_code: "10001",
      country_code: "US",
      is_default: true,
    };

    const formB: AddressFormData = {
      label: "Office",
      name: "User B",
      email: "b@example.com",
      phone: "+1 555 2222",
      address_line_1: "200 B Street",
      city: "Los Angeles",
      postal_code: "90001",
      country_code: "US",
      is_default: true,
    };

    const savedA = await addressService.saveAddress(userA, formA);
    const savedB = await addressService.saveAddress(userB, formB);

    assert.equal(savedA.label, "Office");
    assert.equal(savedB.label, "Office");
    assert.notEqual(savedA.user_id, savedB.user_id);
  });

  it("7. addressService enforces single default address and auto-promotes on delete", async () => {
    const testUserId = `test_defaults_${Date.now()}`;

    // Add 1st address (should auto-become default)
    const addr1 = await addressService.saveAddress(testUserId, {
      label: "Office",
      name: "Alice",
      email: "alice@example.com",
      phone: "+1 555 123 4567",
      address_line_1: "111 First Ave",
      city: "New York",
      postal_code: "10001",
      country_code: "US",
      is_default: false, // will become true because it's first
    });
    assert.equal(addr1.is_default, true);

    // Add 2nd address as default
    const addr2 = await addressService.saveAddress(testUserId, {
      label: "Warehouse",
      name: "Alice",
      email: "alice@example.com",
      phone: "+1 555 123 4567",
      address_line_1: "222 Second Ave",
      city: "New York",
      postal_code: "10002",
      country_code: "US",
      is_default: true,
    });
    assert.equal(addr2.is_default, true);

    // Verify 1st address is no longer default
    const current = await addressService.getAddresses(testUserId);
    const refreshed1 = current.find((a) => a.id === addr1.id);
    assert.equal(refreshed1?.is_default, false);

    // Delete the default address (addr2)
    const delResult = await addressService.deleteAddress(testUserId, addr2.id);
    assert.equal(delResult.success, true);

    // addr1 should now be promoted to default
    assert.equal(delResult.addresses[0].id, addr1.id);
    assert.equal(delResult.addresses[0].is_default, true);
  });

  it("8. notify helper dispatches top-right flash notifications", () => {
    // Mock window & sessionStorage for Node.js test environment
    const mockStorage: Record<string, string> = {};
    const eventsDispatched: any[] = [];

    (global as any).window = {
      dispatchEvent: (evt: any) => eventsDispatched.push(evt),
    };
    (global as any).sessionStorage = {
      setItem: (key: string, val: string) => {
        mockStorage[key] = val;
      },
      getItem: (key: string) => mockStorage[key] || null,
      removeItem: (key: string) => {
        delete mockStorage[key];
      },
    };
    (global as any).CustomEvent = class {
      type: string;
      detail: any;
      constructor(type: string, opts: any) {
        this.type = type;
        this.detail = opts?.detail;
      }
    };

    // Test notify.success
    const tSuccess = notify.success("Address saved successfully");
    assert.ok(tSuccess);
    assert.equal(tSuccess.type, "success");
    assert.equal(tSuccess.message, "Address saved successfully");
    assert.ok(eventsDispatched.some((e) => e.type === FLASH_TOAST_EVENT_NAME && e.detail.message === "Address saved successfully"));

    // Test notify.error
    const tError = notify.error("You already have an Office address");
    assert.ok(tError);
    assert.equal(tError.type, "error");
    assert.equal(tError.message, "You already have an Office address");

    // Test peek & consume
    assert.equal(peekFlashToast()?.message, "You already have an Office address");
    const consumed = consumeFlashToast();
    assert.equal(consumed?.message, "You already have an Office address");
    assert.equal(consumeFlashToast(), null); // Consumed atomically
  });
});
