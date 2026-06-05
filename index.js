import 'dotenv/config';
import axios from 'axios';
import { normalizePhone } from './normalizer.js';
import { generateAndEmailReport } from './reporter.js';

// ─── Token Cache ───────────────────────────────────────────────────────────────
const SAFETY_WINDOW_MS = 60_000;
const tokenCache = new Map();

const stores = {
    cocoonbeauty: {
        domain: process.env.STORE_DOMAIN,
        clientId: process.env.CLIENT_ID,
        clientSecret: process.env.CLIENT_SECRET,
    },
};

async function getAccessToken(storeKey) {
    const store = stores[storeKey];
    if (!store) throw new Error(`Unknown store key: ${storeKey}`);

    const cached = tokenCache.get(storeKey);
    if (cached && cached.expiresAt - Date.now() > SAFETY_WINDOW_MS) {
        return cached.token;
    }

    const res = await axios.post(
        `https://${store.domain}/admin/oauth/access_token`,
        {
            client_id: store.clientId,
            client_secret: store.clientSecret,
            grant_type: 'client_credentials',
        },
        { headers: { 'Content-Type': 'application/json' }, timeout: 10_000 },
    );

    const token = res.data.access_token;
    if (!token) throw new Error(`No access_token for ${storeKey}: ${JSON.stringify(res.data)}`);

    const ttl = res.data.expires_in ? res.data.expires_in * 1000 : 5 * 60 * 1000;
    tokenCache.set(storeKey, { token, expiresAt: Date.now() + ttl });
    return token;
}

// ─── GraphQL Helper ────────────────────────────────────────────────────────────
async function graphql(storeKey, query, variables = {}, retries = 5) {
    const token = await getAccessToken(storeKey);
    const store = stores[storeKey];

    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const res = await axios.post(
                `https://${store.domain}/admin/api/2025-01/graphql.json`,
                { query, variables },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Shopify-Access-Token': token,
                    },
                    timeout: 60_000,
                },
            );

            // Handle Shopify GraphQL-level errors
            if (res.data.errors) {
                const isThrottled = res.data.errors.some(e => e.extensions?.code === 'THROTTLED');
                if (isThrottled) {
                    const waitTime = 2000 * attempt;
                    console.log(`  ⏳ Throttled, waiting ${waitTime}ms (attempt ${attempt}/${retries})...`);
                    await sleep(waitTime);
                    continue;
                }
                // Non-throttle GraphQL error — don't retry
                throw new Error(JSON.stringify(res.data.errors));
            }

            // Monitor API cost budget
            const cost = res.data.extensions?.cost;
            if (cost) {
                const { actualQueryCost, throttleStatus } = cost;
                const { currentlyAvailable, restoreRate } = throttleStatus;
                if (currentlyAvailable < actualQueryCost * 3) {
                    const waitTime = Math.ceil((actualQueryCost * 3 - currentlyAvailable) / restoreRate) * 1000;
                    console.log(`  ⏳ API budget low, waiting ${waitTime}ms...`);
                    await sleep(waitTime);
                }
            }

            return res.data.data;

        } catch (err) {
            const isTimeout = err.code === 'ECONNABORTED' || err.message?.includes('timeout');
            const is500 = err.response?.status === 500;
            const is503 = err.response?.status === 503;
            const isNetworkError = ['EHOSTUNREACH', 'EADDRNOTAVAIL', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND'].includes(err.code); // 👈 add this
            const isRetryable = isTimeout || is500 || is503 || isNetworkError; // 👈 update this


            if (isRetryable && attempt < retries) {
                const waitTime = Math.min(1000 * Math.pow(2, attempt), 30000); // exponential backoff, max 30s
                console.log(`  ⚠️  ${is500 ? '500 Server Error' : is503 ? '503 Service Unavailable' : 'Timeout'} — retrying in ${waitTime}ms (attempt ${attempt}/${retries})...`);
                await sleep(waitTime);
                continue;
            }

            // Final attempt failed or non-retryable error
            const reason = is500 ? 'Shopify 500 Server Error'
                : is503 ? 'Shopify 503 Service Unavailable'
                    : isTimeout ? 'Request timed out after 60s'
                        : isNetworkError ? `Network error: ${err.code}`
                            : err.message;
            throw new Error(reason);
        }
    }
}

// ─── Fetch Customers (paginated) ───────────────────────────────────────────────
async function fetchCustomers(storeKey) {
    const customers = [];
    const noAddressPhone = []; // customers with no phone in address
    let cursor = null;
    let page = 0;

    const query = `
    query fetchCustomers($cursor: String) {
      customers(first: 250, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        edges {
          node {
            id
            firstName
            lastName
            email
            phone
            defaultAddress {
              phone
              countryCodeV2
            }
          }
        }
      }
    }
  `;

    do {
        page++;
        console.log(`📄 Fetching page ${page}...`);
        const data = await graphql(storeKey, query, { cursor });
        const { edges, pageInfo } = data.customers;

        edges.forEach(({ node }) => {
            if (!node.phone) {
                if (node.defaultAddress?.phone) {
                    customers.push(node); // has address phone → process
                } else {
                    noAddressPhone.push(node); // no address phone → log as failed
                }
            }
        });

        cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
        await sleep(1000);
    } while (cursor);

    console.log(`✅ Found ${customers.length} customers to process`);
    console.log(`⚠️  Found ${noAddressPhone.length} customers with no address phone`);
    return { customers, noAddressPhone };
}

// ─── Update Customer Phone ─────────────────────────────────────────────────────
async function updateCustomerPhone(storeKey, customerId, phone) {
    const mutation = `
    mutation updatePhone($input: CustomerInput!) {
      customerUpdate(input: $input) {
        customer { id phone }
        userErrors { field message }
      }
    }
  `;

    let data;
    try {
        data = await graphql(storeKey, mutation, {
            input: { id: customerId, phone },
        });
    } catch (err) {
        throw new Error(err.message); // already human-readable from graphql()
    }

    const { userErrors } = data.customerUpdate;
    if (userErrors.length > 0) {
        throw new Error(userErrors.map(e => e.message).join(', '));
    }

    return data.customerUpdate.customer;
}


// ─── Helpers ───────────────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fullName(c) {
    return [c.firstName, c.lastName].filter(Boolean).join(' ') || '(no name)';
}

// ─── Main ──────────────────────────────────────────────────────────────────────
async function main() {
    const storeKey = 'cocoonbeauty';
    const updated = [];
    const failed = [];

    console.log('🚀 Starting phone backfill...\n');

    const { customers, noAddressPhone } = await fetchCustomers(storeKey);

    // Pre-populate failed with customers who have no address phone
    noAddressPhone.forEach(customer => {
        failed.push({
            id: customer.id,
            name: fullName(customer),
            email: customer.email,
            rawPhone: '',
            country: customer.defaultAddress?.countryCodeV2 || 'N/A',
            reason: 'No phone in address',
        });
    });

    for (let i = 0; i < customers.length; i++) {
        const customer = customers[i];
        const rawPhone = customer.defaultAddress.phone;
        const countryCode = customer.defaultAddress.countryCodeV2;

        console.log(`[${i + 1}/${customers.length}] Processing ${fullName(customer)} (${customer.id})`);

        const normalized = normalizePhone(rawPhone, countryCode);

        if (!normalized.success) {
            failed.push({
                id: customer.id,
                name: fullName(customer),
                email: customer.email,
                rawPhone: normalized.original || rawPhone, // use snapshotted original
                country: countryCode,
                reason: normalized.reason,
            });
            continue;
        }

        try {
            await updateCustomerPhone(storeKey, customer.id, normalized.formatted);
            updated.push({
                id: customer.id,
                name: fullName(customer),
                email: customer.email,
                rawPhone: normalized.original, // snapshotted original
                formattedPhone: normalized.formatted,
                country: countryCode,
            });
            console.log(`  ✅ Updated → ${normalized.formatted}`);
        } catch (err) {
            failed.push({
                id: customer.id,
                name: fullName(customer),
                email: customer.email,
                rawPhone: normalized.original, // snapshotted original
                country: countryCode,
                reason: err.message,
            });
            console.log(`  ❌ Failed → ${err.message}`);
        }

        await sleep(300);
    }

    console.log(`\n📊 Done. Updated: ${updated.length} | Failed: ${failed.length}`);
    await generateAndEmailReport(updated, failed);
}


main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});
