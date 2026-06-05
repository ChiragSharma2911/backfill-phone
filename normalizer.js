const countryDialingCodes = {
    AC: '+247', AD: '+376', AE: '+971', AF: '+93', AG: '+1268', AI: '+1264', AL: '+355',
    AM: '+374', AO: '+244', AQ: '+672', AR: '+54', AS: '+1684', AT: '+43', AU: '+61',
    AW: '+297', AX: '+358', AZ: '+994', BA: '+387', BB: '+1246', BD: '+880', BE: '+32',
    BF: '+226', BG: '+359', BH: '+973', BI: '+257', BJ: '+229', BL: '+590', BM: '+1441',
    BN: '+673', BO: '+591', BQ: '+599', BR: '+55', BS: '+1242', BT: '+975', BW: '+267',
    BY: '+375', BZ: '+501', CA: '+1', CC: '+61', CD: '+243', CF: '+236', CG: '+242',
    CH: '+41', CI: '+225', CK: '+682', CL: '+56', CM: '+237', CN: '+86', CO: '+57',
    CR: '+506', CU: '+53', CV: '+238', CW: '+599', CX: '+61', CY: '+357', CZ: '+420',
    DE: '+49', DJ: '+253', DK: '+45', DM: '+1767', DO: '+1809', DZ: '+213', EC: '+593',
    EE: '+372', EG: '+20', EH: '+212', ER: '+291', ES: '+34', ET: '+251', FI: '+358',
    FJ: '+679', FK: '+500', FM: '+691', FO: '+298', FR: '+33', GA: '+241', GB: '+44',
    GD: '+1473', GE: '+995', GF: '+594', GG: '+44', GH: '+233', GI: '+350', GL: '+299',
    GM: '+220', GN: '+224', GP: '+590', GQ: '+240', GR: '+30', GS: '+500', GT: '+502',
    GU: '+1671', GW: '+245', GY: '+592', HK: '+852', HN: '+504', HR: '+385', HT: '+509',
    HU: '+36', ID: '+62', IE: '+353', IL: '+972', IM: '+44', IN: '+91', IO: '+246',
    IQ: '+964', IR: '+98', IS: '+354', IT: '+39', JE: '+44', JM: '+1876', JO: '+962',
    JP: '+81', KE: '+254', KG: '+996', KH: '+855', KI: '+686', KM: '+269', KN: '+1869',
    KP: '+850', KR: '+82', KW: '+965', KY: '+1345', KZ: '+7', LA: '+856', LB: '+961',
    LC: '+1758', LI: '+423', LK: '+94', LR: '+231', LS: '+266', LT: '+370', LU: '+352',
    LV: '+371', LY: '+218', MA: '+212', MC: '+377', MD: '+373', ME: '+382', MF: '+590',
    MG: '+261', MH: '+692', MK: '+389', ML: '+223', MM: '+95', MN: '+976', MO: '+853',
    MP: '+1670', MQ: '+596', MR: '+222', MS: '+1664', MT: '+356', MU: '+230', MV: '+960',
    MW: '+265', MX: '+52', MY: '+60', MZ: '+258', NA: '+264', NC: '+687', NE: '+227',
    NF: '+672', NG: '+234', NI: '+505', NL: '+31', NO: '+47', NP: '+977', NR: '+674',
    NU: '+683', NZ: '+64', OM: '+968', PA: '+507', PE: '+51', PF: '+689', PG: '+675',
    PH: '+63', PK: '+92', PL: '+48', PM: '+508', PR: '+1787', PS: '+970', PT: '+351',
    PW: '+680', PY: '+595', QA: '+974', RE: '+262', RO: '+40', RS: '+381', RU: '+7',
    RW: '+250', SA: '+966', SB: '+677', SC: '+248', SD: '+249', SE: '+46', SG: '+65',
    SH: '+290', SI: '+386', SJ: '+47', SK: '+421', SL: '+232', SM: '+378', SN: '+221',
    SO: '+252', SR: '+597', SS: '+211', ST: '+239', SV: '+503', SX: '+1721', SY: '+963',
    SZ: '+268', TC: '+1649', TD: '+235', TG: '+228', TH: '+66', TJ: '+992', TK: '+690',
    TL: '+670', TM: '+993', TN: '+216', TO: '+676', TR: '+90', TT: '+1868', TV: '+688',
    TW: '+886', TZ: '+255', UA: '+380', UG: '+256', US: '+1', UY: '+598', UZ: '+998',
    VA: '+39', VC: '+1784', VE: '+58', VG: '+1284', VI: '+1340', VN: '+84', VU: '+678',
    WF: '+681', WS: '+685', XK: '+383', YE: '+967', YT: '+262', ZA: '+27', ZM: '+260',
    ZW: '+263'
};

// All dialing codes sorted longest first for prefix matching
const allDialingCodes = Object.values(countryDialingCodes)
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort((a, b) => b.length - a.length);

// Convert Arabic-Indic digits → Western digits
function convertArabicIndicDigits(str) {
    return str.replace(/[٠١٢٣٤٥٦٧٨٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
}

// Detect dialing code from a +XXX... number
function detectDialingCode(phone) {
    if (!phone.startsWith('+')) return null;
    return allDialingCodes.find(code => phone.startsWith(code)) || null;
}

// Remove any known dialing code prefix (with or without +) from start of string
// e.g. +971971501234567 → +971501234567
// e.g. +9719710502003097 → +971502003097 (strips embedded 971 without +)
function stripLeadingDialingCodes(phone) {
    let changed = true;
    while (changed) {
        changed = false;

        // Case A: +{code}+{anything} → strip first code
        for (const code of allDialingCodes) {
            if (phone.startsWith(code + '+')) {
                phone = phone.substring(code.length);
                changed = true;
                break;
            }
        }

        // Case B: +{code}{sameCodeDigits}{anything} → strip the duplicate code digits
        // e.g. +971971501234567 → +971501234567
        // e.g. +9719710502003097 → +9710502003097 → then loop again
        for (const code of allDialingCodes) {
            const codeDigits = code.substring(1); // e.g. '971'
            const afterCode = phone.substring(code.length); // everything after +971

            if (phone.startsWith(code) && afterCode.startsWith(codeDigits)) {
                // Strip just the duplicate digits, keep +code
                phone = code + afterCode.substring(codeDigits.length);
                changed = true;
                break;
            }
        }
    }
    return phone;
}

export function normalizePhone(rawPhone, countryCode) {
    if (!rawPhone) return { success: false, reason: 'No phone in address' };

    const original = rawPhone;

    // Step 1: Convert Arabic-Indic digits → Western digits
    let phone = convertArabicIndicDigits(rawPhone);

    // Step 2: Strip spaces, dashes, slashes
    phone = phone.replace(/[\s\-\/]/g, '');

    // Step 3: Resolve dialing code
    let dialingCode = countryCode ? countryDialingCodes[countryCode] : null;

    if (!dialingCode) {
        // Pre-clean +0 prefix before trying to detect/infer
        // e.g. +0503879816 → 503879816 (then handled as plain digits below)
        if (phone.startsWith('+0')) {
            phone = phone.substring(2); // strip +0 entirely → treat as plain local number
        }

        if (phone.startsWith('+')) {
            // Detect dialing code from the number itself
            dialingCode = detectDialingCode(phone);
        }

        if (!dialingCode) {
            // Plain number with null country — infer from UAE number patterns
            const digitsOnly = phone.replace(/\D/g, '');
            if (/^5\d{8}$/.test(digitsOnly)) {
                dialingCode = '+971';
                console.log(`  ℹ️  Null country, inferred UAE mobile (+971) for: ${phone}`);
            } else if (/^[2-4679]\d{7}$/.test(digitsOnly)) {
                dialingCode = '+971';
                console.log(`  ℹ️  Null country, inferred UAE landline (+971) for: ${phone}`);
            } else {
                return {
                    success: false,
                    reason: `Cannot determine country for plain number (no country set): ${phone}`,
                    original
                };
            }
        }
    }

    // Step 4.5: Re-detect dialing code from the number if it starts with +
    // This ensures Steps 4 & 5 work correctly even when country was null
    // and dialingCode was inferred from UAE pattern rather than the number itself
    if (phone.startsWith('+')) {
        const detectedFromNumber = detectDialingCode(phone);
        if (detectedFromNumber && detectedFromNumber !== dialingCode) {
            // Number has its own valid country code — use that for prefix cleaning
            dialingCode = detectedFromNumber;
        }
    }


    // Step 4: Handle +{dialingCode}+{anotherCode} — strip leading country code
    // e.g. +971+96897868663 → +96897868663
    // e.g. +964+9647729066775 → +9647729066775
    if (phone.startsWith(dialingCode + '+')) {
        phone = phone.substring(dialingCode.length);
    }

    // Step 5: Handle +{dialingCode}00... — strip 00 junk after valid code
    // e.g. +9710096551422796 → +96551422796
    if (phone.startsWith(dialingCode + '00')) {
        const afterCode = phone.substring(dialingCode.length);
        phone = '+' + afterCode.substring(2);
    }

    // Step 6: Handle +0 prefix
    // e.g. +0526111154 → +971526111154
    if (phone.startsWith('+0')) {
        phone = dialingCode + phone.substring(2);
    }
    // Step 7: 00 prefix → +
    // e.g. 00971561111477 → +971561111477
    else if (phone.startsWith('00')) {
        phone = '+' + phone.substring(2);
    }
    // Step 8: Single 0 prefix → dialing code
    // e.g. 0561111477 → +971561111477
    else if (phone.startsWith('0')) {
        phone = dialingCode + phone.substring(1);
    }

    // Step 9: Strip any embedded duplicate/repeated dialing codes
    // e.g. +971971501234567 → +971501234567
    // e.g. +9719710502003097 → +971502003097 (strips embedded 971)
    // e.g. +964+9647729066775 → already handled in Step 4, but catches digits-only duplicates
    phone = stripLeadingDialingCodes(phone);

    // Step 10: Add dialing code if no + at all
    // e.g. 971561111477 → +971561111477
    if (!phone.startsWith('+')) {
        phone = dialingCode + phone;
    }

    // Step 11: E.164 validation (+ followed by 7–15 digits only)
    if (!/^\+\d{7,15}$/.test(phone)) {
        return { success: false, reason: `Invalid format after normalization: ${phone}`, original };
    }

    return { success: true, formatted: phone, original };
}
