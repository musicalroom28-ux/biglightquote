'use strict';

// ===== State =====
let state = {
    projectInfo: {
        eventName: '',
        clientName: '',
        quoteDate: '',
        eventDate: '',
        managerName: ''
    },
    personnel: [
        { grade: '1급', count: '', unitPrice: '', days: '' },
        { grade: '2급', count: '', unitPrice: '', days: '' },
        { grade: '3급', count: '', unitPrice: '', days: '' }
    ],
    equipment: [
        { id: 1, category: '무빙스팟', itemName: '무빙스팟', qty: '', unitPrice: '', days: '' },
        { id: 2, category: '무빙워시', itemName: '무빙워시', qty: '', unitPrice: '', days: '' }
    ],
    extraFees: [],
    discounts: [],
    vatApplied: true,
    payments: {
        date: '',
        personnel: [],
        rental: []
    },
    _nextId: 100
};

const STORAGE_KEY = 'stage-lighting-quote-v1';

// ===== Storage =====
function saveToStorage() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
}

function loadFromStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        // Merge carefully to preserve structure
        if (saved.projectInfo) state.projectInfo = { ...state.projectInfo, ...saved.projectInfo };
        if (Array.isArray(saved.personnel) && saved.personnel.length === 3) state.personnel = saved.personnel;
        if (Array.isArray(saved.equipment)) state.equipment = saved.equipment;
        if (Array.isArray(saved.extraFees)) state.extraFees = saved.extraFees;
        if (Array.isArray(saved.discounts)) state.discounts = saved.discounts;
        if (typeof saved.vatApplied === 'boolean') state.vatApplied = saved.vatApplied;
        if (saved.payments) {
            state.payments = {
                date: saved.payments.date || '',
                personnel: Array.isArray(saved.payments.personnel) ? saved.payments.personnel : [],
                rental: Array.isArray(saved.payments.rental) ? saved.payments.rental : []
            };
        }
        if (typeof saved._nextId === 'number') state._nextId = saved._nextId;
    } catch (_) {}
}

// ===== Number Utilities =====
function toNum(v) {
    if (v === '' || v === null || v === undefined) return 0;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) || n < 0 ? 0 : n;
}

function fmt(n) {
    return Math.round(toNum(n)).toLocaleString('ko-KR');
}

function fmtW(n) {
    return fmt(n) + '원';
}

function toNumSigned(v) {
    if (v === '' || v === null || v === undefined) return 0;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) ? 0 : n;
}

function fmtWSigned(n) {
    const num = Math.round(toNumSigned(n));
    if (num < 0) return '-' + Math.abs(num).toLocaleString('ko-KR') + '원';
    return num.toLocaleString('ko-KR') + '원';
}

// ===== Calculations =====
function personnelAmount(p) {
    return toNum(p.count) * toNum(p.unitPrice) * toNum(p.days);
}

function equipmentAmount(e) {
    return toNum(e.qty) * toNum(e.unitPrice) * toNum(e.days);
}

function calcTotals() {
    const personnelSub = state.personnel.reduce((s, p) => s + personnelAmount(p), 0);
    const equipmentSub = state.equipment.reduce((s, e) => s + equipmentAmount(e), 0);
    const extraSub = state.extraFees.reduce((s, f) => s + toNumSigned(f.amount), 0);
    const discountSub = state.discounts.reduce((s, d) => s + toNum(d.amount), 0);
    const supply = personnelSub + equipmentSub + extraSub - discountSub;
    const vat = state.vatApplied ? Math.round(supply * 0.1) : 0;
    const total = supply + vat;
    return { personnelSub, equipmentSub, extraSub, discountSub, supply, vat, total };
}

// ===== Payment Receipt Calculations =====
function paymentPersonnelAmount(p) {
    return toNum(p.unitPrice) * toNum(p.days);
}

// 개인별 지급: 사업소득 원천징수 3.3%(소득세 3% + 지방소득세 0.3%) 공제
function paymentPersonnelTax(amount) {
    return Math.round(toNum(amount) * 0.033);
}

function paymentPersonnelNet(amount) {
    return toNum(amount) - paymentPersonnelTax(amount);
}

// 렌탈업체 지급: 공급가액에 부가세 10% 가산
function paymentRentalVat(amount) {
    return Math.round(toNum(amount) * 0.1);
}

function paymentRentalTotal(amount) {
    return toNum(amount) + paymentRentalVat(amount);
}

function calcPaymentTotals() {
    const personnelGross = state.payments.personnel.reduce((s, p) => s + paymentPersonnelAmount(p), 0);
    const personnelTax = state.payments.personnel.reduce((s, p) => s + paymentPersonnelTax(paymentPersonnelAmount(p)), 0);
    const personnelNet = personnelGross - personnelTax;

    const rentalSupply = state.payments.rental.reduce((s, r) => s + toNum(r.amount), 0);
    const rentalVat = state.payments.rental.reduce((s, r) => s + paymentRentalVat(r.amount), 0);
    const rentalTotal = rentalSupply + rentalVat;

    const grandTotal = personnelNet + rentalTotal;

    return { personnelGross, personnelTax, personnelNet, rentalSupply, rentalVat, rentalTotal, grandTotal };
}

// ===== Update Handlers =====
function updateProjectInfo(field, value) {
    state.projectInfo[field] = value;
    saveToStorage();
}

function updatePersonnel(idx, field, value) {
    if (value !== '' && parseFloat(value) < 0) {
        value = '0';
        document.querySelectorAll(`#personnel-tbody tr`)[idx]
            .querySelectorAll('input[type=number]')[['count','unitPrice','days'].indexOf(field)].value = '0';
    }
    state.personnel[idx][field] = value;
    refreshPersonnelRow(idx);
    refreshSummary();
    saveToStorage();
}

function updateEquipment(id, field, value) {
    const eq = state.equipment.find(e => e.id === id);
    if (!eq) return;
    if (field !== 'itemName' && value !== '' && parseFloat(value) < 0) value = '0';
    eq[field] = value;
    refreshEquipmentRow(id);
    refreshSummary();
    saveToStorage();
}

function updateExtraFee(id, field, value) {
    const fee = state.extraFees.find(f => f.id === id);
    if (!fee) return;
    fee[field] = value;
    refreshExtraSubtotal();
    refreshSummary();
    saveToStorage();
}

function updateVat(checked) {
    state.vatApplied = checked;
    refreshSummary();
    saveToStorage();
}

function updatePaymentDate(value) {
    state.payments.date = value;
    saveToStorage();
}

// ===== Equipment / ExtraFee Management =====
function addEquipment() {
    state.equipment.push({
        id: state._nextId++,
        category: '기타장비',
        itemName: '',
        qty: '',
        unitPrice: '',
        days: ''
    });
    renderEquipmentTable();
    refreshSummary();
    saveToStorage();
    // Focus the new item name input
    const rows = document.querySelectorAll('#equipment-tbody tr');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
        const inp = lastRow.querySelector('input[type="text"]');
        if (inp) inp.focus();
    }
}

function removeEquipment(id) {
    state.equipment = state.equipment.filter(e => e.id !== id);
    renderEquipmentTable();
    refreshSummary();
    saveToStorage();
}

function addExtraFee() {
    state.extraFees.push({
        id: state._nextId++,
        name: '',
        description: '',
        amount: ''
    });
    renderExtraTable();
    refreshSummary();
    saveToStorage();
    const rows = document.querySelectorAll('#extra-tbody tr');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
        const inp = lastRow.querySelector('input[type="text"]');
        if (inp) inp.focus();
    }
}

function removeExtraFee(id) {
    state.extraFees = state.extraFees.filter(f => f.id !== id);
    renderExtraTable();
    refreshSummary();
    saveToStorage();
}

function addDiscount() {
    state.discounts.push({
        id: state._nextId++,
        name: '',
        description: '',
        amount: ''
    });
    renderDiscountTable();
    refreshSummary();
    saveToStorage();
    const rows = document.querySelectorAll('#discount-tbody tr');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
        const inp = lastRow.querySelector('input[type="text"]');
        if (inp) inp.focus();
    }
}

function removeDiscount(id) {
    state.discounts = state.discounts.filter(d => d.id !== id);
    renderDiscountTable();
    refreshSummary();
    saveToStorage();
}

function updateDiscount(id, field, value) {
    const disc = state.discounts.find(d => d.id === id);
    if (!disc) return;
    if (field === 'amount' && value !== '' && parseFloat(value) < 0) value = '0';
    disc[field] = value;
    refreshDiscountSubtotal();
    refreshSummary();
    saveToStorage();
}

// ===== Payment Receipt: Personnel / Rental Management =====
function addPaymentPersonnel() {
    state.payments.personnel.push({ id: state._nextId++, name: '', position: '', payMethod: '', unitPrice: '', days: '' });
    renderPaymentPersonnelTable();
    refreshPaymentSummary();
    saveToStorage();
    const rows = document.querySelectorAll('#payment-personnel-tbody tr');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
        const inp = lastRow.querySelector('input[type="text"]');
        if (inp) inp.focus();
    }
}

function removePaymentPersonnel(id) {
    state.payments.personnel = state.payments.personnel.filter(p => p.id !== id);
    renderPaymentPersonnelTable();
    refreshPaymentSummary();
    saveToStorage();
}

function updatePaymentPersonnel(id, field, value) {
    const p = state.payments.personnel.find(x => x.id === id);
    if (!p) return;
    if ((field === 'unitPrice' || field === 'days') && value !== '' && parseFloat(value) < 0) value = '0';
    p[field] = value;
    refreshPaymentPersonnelRow(id);
    refreshPaymentSummary();
    saveToStorage();
}

function addPaymentRental() {
    state.payments.rental.push({ id: state._nextId++, company: '', description: '', amount: '' });
    renderPaymentRentalTable();
    refreshPaymentSummary();
    saveToStorage();
    const rows = document.querySelectorAll('#payment-rental-tbody tr');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
        const inp = lastRow.querySelector('input[type="text"]');
        if (inp) inp.focus();
    }
}

function removePaymentRental(id) {
    state.payments.rental = state.payments.rental.filter(r => r.id !== id);
    renderPaymentRentalTable();
    refreshPaymentSummary();
    saveToStorage();
}

function updatePaymentRental(id, field, value) {
    const r = state.payments.rental.find(x => x.id === id);
    if (!r) return;
    if (field === 'amount' && value !== '' && parseFloat(value) < 0) value = '0';
    r[field] = value;
    refreshPaymentRentalRow(id);
    refreshPaymentSummary();
    saveToStorage();
}

// ===== Render: Personnel =====
function renderPersonnelTable() {
    const tbody = document.getElementById('personnel-tbody');
    tbody.innerHTML = '';
    state.personnel.forEach((p, i) => {
        const tr = document.createElement('tr');
        const amt = personnelAmount(p);
        tr.innerHTML = `
            <td><span class="grade-badge">${p.grade}</span></td>
            <td><input type="number" min="0" step="1" value="${p.count}"
                placeholder="0" oninput="updatePersonnel(${i},'count',this.value)"></td>
            <td><input type="number" min="0" step="1000" value="${p.unitPrice}"
                placeholder="0" oninput="updatePersonnel(${i},'unitPrice',this.value)"></td>
            <td><input type="number" min="0" step="1" value="${p.days}"
                placeholder="0" oninput="updatePersonnel(${i},'days',this.value)"></td>
            <td><input type="text" readonly value="${fmtW(amt)}" id="p-amt-${i}"></td>`;
        tbody.appendChild(tr);
    });
    refreshPersonnelSubtotal();
}

function refreshPersonnelRow(idx) {
    const el = document.getElementById(`p-amt-${idx}`);
    if (el) el.value = fmtW(personnelAmount(state.personnel[idx]));
    refreshPersonnelSubtotal();
}

function refreshPersonnelSubtotal() {
    const sub = state.personnel.reduce((s, p) => s + personnelAmount(p), 0);
    const el = document.getElementById('personnel-subtotal');
    if (el) el.textContent = fmtW(sub);
}

// ===== Render: Equipment =====
function renderEquipmentTable() {
    const tbody = document.getElementById('equipment-tbody');
    tbody.innerHTML = '';
    state.equipment.forEach(e => {
        const tr = document.createElement('tr');
        const amt = equipmentAmount(e);
        const isFixed = e.category !== '기타장비';
        tr.innerHTML = `
            <td>${isFixed
                ? `<span class="fixed-item">${e.itemName}</span>`
                : `<input type="text" value="${e.itemName}" placeholder="품목명 입력"
                    oninput="updateEquipment(${e.id},'itemName',this.value)">`}
            </td>
            <td><input type="number" min="0" step="1" value="${e.qty}"
                placeholder="0" oninput="updateEquipment(${e.id},'qty',this.value)"></td>
            <td><input type="number" min="0" step="1000" value="${e.unitPrice}"
                placeholder="0" oninput="updateEquipment(${e.id},'unitPrice',this.value)"></td>
            <td><input type="number" min="0" step="1" value="${e.days}"
                placeholder="0" oninput="updateEquipment(${e.id},'days',this.value)"></td>
            <td><input type="text" readonly value="${fmtW(amt)}" id="e-amt-${e.id}"></td>
            <td>${isFixed ? '' : `<button class="btn-delete" onclick="removeEquipment(${e.id})" title="삭제">&#215;</button>`}</td>`;
        tbody.appendChild(tr);
    });
    refreshEquipmentSubtotal();
}

function refreshEquipmentRow(id) {
    const e = state.equipment.find(eq => eq.id === id);
    const el = document.getElementById(`e-amt-${id}`);
    if (e && el) el.value = fmtW(equipmentAmount(e));
    refreshEquipmentSubtotal();
}

function refreshEquipmentSubtotal() {
    const sub = state.equipment.reduce((s, e) => s + equipmentAmount(e), 0);
    const el = document.getElementById('equipment-subtotal');
    if (el) el.textContent = fmtW(sub);
}

// ===== Render: Extra Fees =====
function renderExtraTable() {
    const tbody = document.getElementById('extra-tbody');
    tbody.innerHTML = '';

    if (state.extraFees.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="4">
            <div class="empty-state">아직 항목이 없습니다. 아래 "+ 항목 추가" 버튼을 눌러 운반비, 셋업비, 출장비 등을 추가하세요.</div>
        </td>`;
        tbody.appendChild(tr);
    } else {
        state.extraFees.forEach(f => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><input type="text" value="${f.name}" placeholder="예: 운반비, 셋업/철수비"
                    oninput="updateExtraFee(${f.id},'name',this.value)"></td>
                <td><input type="text" value="${f.description}" placeholder="설명 (선택)"
                    oninput="updateExtraFee(${f.id},'description',this.value)"></td>
                <td><input type="number" step="1000" value="${f.amount}"
                    placeholder="0" oninput="updateExtraFee(${f.id},'amount',this.value)"></td>
                <td><button class="btn-delete" onclick="removeExtraFee(${f.id})" title="삭제">&#215;</button></td>`;
            tbody.appendChild(tr);
        });
    }
    refreshExtraSubtotal();
}

function refreshExtraSubtotal() {
    const sub = state.extraFees.reduce((s, f) => s + toNumSigned(f.amount), 0);
    const el = document.getElementById('extra-subtotal');
    if (el) el.textContent = fmtWSigned(sub);
}

// ===== Render: Discounts =====
function renderDiscountTable() {
    const tbody = document.getElementById('discount-tbody');
    tbody.innerHTML = '';

    if (state.discounts.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="4">
            <div class="empty-state">할인 항목이 없습니다. 아래 "+ 할인 추가" 버튼을 눌러 할인금액을 추가하세요.</div>
        </td>`;
        tbody.appendChild(tr);
    } else {
        state.discounts.forEach(d => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><input type="text" value="${d.name}" placeholder="예: 장기거래 할인, 조기계약 할인"
                    oninput="updateDiscount(${d.id},'name',this.value)"></td>
                <td><input type="text" value="${d.description}" placeholder="설명 (선택)"
                    oninput="updateDiscount(${d.id},'description',this.value)"></td>
                <td><input type="number" min="0" step="1000" value="${d.amount}"
                    placeholder="0" oninput="updateDiscount(${d.id},'amount',this.value)"></td>
                <td><button class="btn-delete" onclick="removeDiscount(${d.id})" title="삭제">&#215;</button></td>`;
            tbody.appendChild(tr);
        });
    }
    refreshDiscountSubtotal();
}

function refreshDiscountSubtotal() {
    const sub = state.discounts.reduce((s, d) => s + toNum(d.amount), 0);
    const el = document.getElementById('discount-subtotal');
    if (el) el.textContent = sub > 0 ? '-' + fmt(sub) + '원' : '0원';
}

// ===== Render: Payment Receipt =====
function renderPaymentPersonnelTable() {
    const tbody = document.getElementById('payment-personnel-tbody');
    tbody.innerHTML = '';

    if (state.payments.personnel.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="9">
            <div class="empty-state">지급 대상이 없습니다. 아래 "+ 인원 추가" 버튼을 눌러 개인별 지급 내역을 추가하세요.</div>
        </td>`;
        tbody.appendChild(tr);
    } else {
        state.payments.personnel.forEach(p => {
            const tr = document.createElement('tr');
            const amt = paymentPersonnelAmount(p);
            const tax = paymentPersonnelTax(amt);
            const net = paymentPersonnelNet(amt);
            tr.innerHTML = `
                <td><input type="text" value="${p.name}" placeholder="성명"
                    oninput="updatePaymentPersonnel(${p.id},'name',this.value)"></td>
                <td><input type="text" value="${p.position}" placeholder="직책"
                    oninput="updatePaymentPersonnel(${p.id},'position',this.value)"></td>
                <td><input type="text" value="${p.payMethod}" placeholder="지급방식"
                    oninput="updatePaymentPersonnel(${p.id},'payMethod',this.value)"></td>
                <td><input type="number" min="0" step="1000" value="${p.unitPrice}"
                    placeholder="0" oninput="updatePaymentPersonnel(${p.id},'unitPrice',this.value)"></td>
                <td><input type="number" min="0" step="1" value="${p.days}"
                    placeholder="0" oninput="updatePaymentPersonnel(${p.id},'days',this.value)"></td>
                <td><input type="text" readonly value="${fmtW(amt)}" id="pp-amt-${p.id}"></td>
                <td><input type="text" readonly value="${fmtW(tax)}" id="pp-tax-${p.id}"></td>
                <td><input type="text" readonly value="${fmtW(net)}" id="pp-net-${p.id}"></td>
                <td><button class="btn-delete" onclick="removePaymentPersonnel(${p.id})" title="삭제">&#215;</button></td>`;
            tbody.appendChild(tr);
        });
    }
    refreshPaymentPersonnelSubtotal();
}

function refreshPaymentPersonnelRow(id) {
    const p = state.payments.personnel.find(x => x.id === id);
    if (!p) return;
    const amt = paymentPersonnelAmount(p);
    const amtEl = document.getElementById(`pp-amt-${id}`);
    const taxEl = document.getElementById(`pp-tax-${id}`);
    const netEl = document.getElementById(`pp-net-${id}`);
    if (amtEl) amtEl.value = fmtW(amt);
    if (taxEl) taxEl.value = fmtW(paymentPersonnelTax(amt));
    if (netEl) netEl.value = fmtW(paymentPersonnelNet(amt));
    refreshPaymentPersonnelSubtotal();
}

function refreshPaymentPersonnelSubtotal() {
    const t = calcPaymentTotals();
    setText('payment-personnel-gross-subtotal', fmtW(t.personnelGross));
    setText('payment-personnel-tax-subtotal', fmtW(t.personnelTax));
    setText('payment-personnel-net-subtotal', fmtW(t.personnelNet));
}

function renderPaymentRentalTable() {
    const tbody = document.getElementById('payment-rental-tbody');
    tbody.innerHTML = '';

    if (state.payments.rental.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="6">
            <div class="empty-state">지급 대상이 없습니다. 아래 "+ 업체 추가" 버튼을 눌러 렌탈업체 지급 내역을 추가하세요.</div>
        </td>`;
        tbody.appendChild(tr);
    } else {
        state.payments.rental.forEach(r => {
            const tr = document.createElement('tr');
            const vat = paymentRentalVat(r.amount);
            const total = paymentRentalTotal(r.amount);
            tr.innerHTML = `
                <td><input type="text" value="${r.company}" placeholder="업체명"
                    oninput="updatePaymentRental(${r.id},'company',this.value)"></td>
                <td><input type="text" value="${r.description}" placeholder="설명 (선택)"
                    oninput="updatePaymentRental(${r.id},'description',this.value)"></td>
                <td><input type="number" min="0" step="1000" value="${r.amount}"
                    placeholder="0" oninput="updatePaymentRental(${r.id},'amount',this.value)"></td>
                <td><input type="text" readonly value="${fmtW(vat)}" id="pr-vat-${r.id}"></td>
                <td><input type="text" readonly value="${fmtW(total)}" id="pr-total-${r.id}"></td>
                <td><button class="btn-delete" onclick="removePaymentRental(${r.id})" title="삭제">&#215;</button></td>`;
            tbody.appendChild(tr);
        });
    }
    refreshPaymentRentalSubtotal();
}

function refreshPaymentRentalRow(id) {
    const r = state.payments.rental.find(x => x.id === id);
    if (!r) return;
    const vatEl = document.getElementById(`pr-vat-${id}`);
    const totalEl = document.getElementById(`pr-total-${id}`);
    if (vatEl) vatEl.value = fmtW(paymentRentalVat(r.amount));
    if (totalEl) totalEl.value = fmtW(paymentRentalTotal(r.amount));
    refreshPaymentRentalSubtotal();
}

function refreshPaymentRentalSubtotal() {
    const t = calcPaymentTotals();
    setText('payment-rental-supply-subtotal', fmtW(t.rentalSupply));
    setText('payment-rental-vat-subtotal', fmtW(t.rentalVat));
    setText('payment-rental-total-subtotal', fmtW(t.rentalTotal));
}

function refreshPaymentSummary() {
    const t = calcPaymentTotals();
    setText('payment-grand-total', fmtW(t.grandTotal));
}

// ===== Summary Panel =====
function refreshSummary() {
    const t = calcTotals();
    setText('sum-personnel', fmtW(t.personnelSub));
    setText('sum-equipment', fmtW(t.equipmentSub));
    setText('sum-extra', fmtWSigned(t.extraSub));
    setText('sum-discount', t.discountSub > 0 ? '-' + fmt(t.discountSub) + '원' : '0원');
    setText('sum-supply', fmtWSigned(t.supply));
    setText('sum-vat', fmtW(t.vat));
    setText('sum-total', fmtWSigned(t.total));
}

function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}

// ===== Clear All =====
function clearAll() {
    if (!confirm('모든 입력 내용을 초기화하시겠습니까?\n이 작업은 되돌릴 수 없습니다.')) return;
    state = {
        projectInfo: { eventName: '', clientName: '', quoteDate: '', eventDate: '', managerName: '' },
        personnel: [
            { grade: '1급', count: '', unitPrice: '', days: '' },
            { grade: '2급', count: '', unitPrice: '', days: '' },
            { grade: '3급', count: '', unitPrice: '', days: '' }
        ],
        equipment: [
            { id: 1, category: '무빙스팟', itemName: '무빙스팟', qty: '', unitPrice: '', days: '' },
            { id: 2, category: '무빙워시', itemName: '무빙워시', qty: '', unitPrice: '', days: '' }
        ],
        extraFees: [],
        discounts: [],
        vatApplied: true,
        payments: {
            date: '',
            personnel: [],
            rental: []
        },
        _nextId: 100
    };
    localStorage.removeItem(STORAGE_KEY);
    initForm();
    showToast('초기화되었습니다.');
}

// ===== Init =====
function initForm() {
    const pi = state.projectInfo;
    setVal('f-eventName', pi.eventName);
    setVal('f-clientName', pi.clientName);
    setVal('f-quoteDate', pi.quoteDate);
    setVal('f-eventDate', pi.eventDate);
    setVal('f-managerName', pi.managerName);

    const vatToggle = document.getElementById('vat-toggle');
    if (vatToggle) vatToggle.checked = state.vatApplied;

    setVal('f-paymentDate', state.payments.date);

    renderPersonnelTable();
    renderEquipmentTable();
    renderExtraTable();
    renderDiscountTable();
    refreshSummary();

    renderPaymentPersonnelTable();
    renderPaymentRentalTable();
    refreshPaymentSummary();
}

function setVal(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
}

// ===== Toast =====
function showToast(msg) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2500);
}

// ===== Modal =====
function showPreview() {
    document.getElementById('pdf-content').innerHTML = buildPDFHTML();
    document.getElementById('preview-modal').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function closePreview() {
    document.getElementById('preview-modal').style.display = 'none';
    document.body.style.overflow = '';
}

function handleModalClick(e) {
    if (e.target === document.getElementById('preview-modal')) closePreview();
}

function showPaymentPreview() {
    document.getElementById('payment-pdf-content').innerHTML = buildPaymentReceiptHTML();
    document.getElementById('payment-preview-modal').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function closePaymentPreview() {
    document.getElementById('payment-preview-modal').style.display = 'none';
    document.body.style.overflow = '';
}

function handlePaymentModalClick(e) {
    if (e.target === document.getElementById('payment-preview-modal')) closePaymentPreview();
}

// ===== PDF HTML Builder =====
function buildPDFHTML() {
    const pi = state.projectInfo;
    const t = calcTotals();

    const fmtDate = d => d ? d.replace(/-/g, '.') : '-';

    const personnelRows = state.personnel.map(p => {
        const amt = personnelAmount(p);
        return `<tr>
            <td>${p.grade}</td>
            <td class="r">${p.count || '-'}</td>
            <td class="r">${p.unitPrice ? fmt(p.unitPrice) : '-'}</td>
            <td class="r">${p.days || '-'}</td>
            <td class="r">${amt ? fmtW(amt) : '-'}</td>
        </tr>`;
    }).join('');

    const equipmentRows = state.equipment.map(e => {
        const amt = equipmentAmount(e);
        return `<tr>
            <td>${e.itemName || '-'}</td>
            <td class="r">${e.qty || '-'}</td>
            <td class="r">${e.unitPrice ? fmt(e.unitPrice) : '-'}</td>
            <td class="r">${e.days || '-'}</td>
            <td class="r">${amt ? fmtW(amt) : '-'}</td>
        </tr>`;
    }).join('');

    const extraRows = state.extraFees.length === 0
        ? `<tr class="empty"><td colspan="3">항목 없음</td></tr>`
        : state.extraFees.map(f => `<tr>
            <td>${f.name || '-'}</td>
            <td>${f.description || '-'}</td>
            <td class="r">${f.amount !== '' && f.amount !== null && f.amount !== undefined ? fmtWSigned(f.amount) : '-'}</td>
          </tr>`).join('');

    const discountRows = state.discounts.length === 0
        ? `<tr class="empty"><td colspan="3">항목 없음</td></tr>`
        : state.discounts.map(d => `<tr>
            <td>${d.name || '-'}</td>
            <td>${d.description || '-'}</td>
            <td class="r" style="color:#b91c1c">${d.amount !== '' && d.amount !== null && d.amount !== undefined && toNum(d.amount) > 0 ? '-' + fmt(d.amount) + '원' : '-'}</td>
          </tr>`).join('');

    const vatRow = state.vatApplied
        ? `<div class="pdf-total-label">부가세 (VAT 10%)</div>
           <div class="pdf-total-value">${fmtW(t.vat)}</div>`
        : `<div class="pdf-total-label" style="opacity:0.6">부가세 (비적용)</div>
           <div class="pdf-total-value" style="opacity:0.6">-</div>`;

    const today = pi.quoteDate || new Date().toISOString().split('T')[0];

    return `
    <div class="pdf-header">
        <div class="pdf-title">견 &nbsp; 적 &nbsp; 서</div>
        <div class="pdf-subtitle">Stage Lighting Quotation</div>
        <div class="pdf-header-line"></div>
    </div>

    <div class="pdf-info-box">
        <div class="pdf-info-row">
            <span class="pdf-info-key">행사명</span>
            <span class="pdf-info-val">${pi.eventName || '-'}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">견적일자</span>
            <span class="pdf-info-val">${fmtDate(pi.quoteDate)}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">고객명</span>
            <span class="pdf-info-val">${pi.clientName || '-'}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">행사일자</span>
            <span class="pdf-info-val">${fmtDate(pi.eventDate)}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">담당자</span>
            <span class="pdf-info-val">${pi.managerName || '-'}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">부가세</span>
            <span class="pdf-info-val">${state.vatApplied ? '포함 (10%)' : '미적용'}</span>
        </div>
    </div>

    <div class="pdf-sec-title">1. 인력 (인건비)</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th style="width:60px">등급</th>
                <th class="r" style="width:80px">인원수 (명)</th>
                <th class="r" style="width:120px">단가 (원/인·일)</th>
                <th class="r" style="width:80px">작업일수 (일)</th>
                <th class="r">금액 (원)</th>
            </tr>
        </thead>
        <tbody>
            ${personnelRows}
            <tr class="sub">
                <td colspan="4" class="r">인력 소계</td>
                <td class="r">${fmtW(t.personnelSub)}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-sec-title">2. 장비</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th>품목명</th>
                <th class="r" style="width:70px">수량 (대)</th>
                <th class="r" style="width:120px">단가 (원/대·일)</th>
                <th class="r" style="width:80px">사용일수 (일)</th>
                <th class="r">금액 (원)</th>
            </tr>
        </thead>
        <tbody>
            ${equipmentRows}
            <tr class="sub">
                <td colspan="4" class="r">장비 소계</td>
                <td class="r">${fmtW(t.equipmentSub)}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-sec-title">3. 부가사용료</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th style="width:160px">항목명</th>
                <th>설명</th>
                <th class="r" style="width:140px">금액 (원)</th>
            </tr>
        </thead>
        <tbody>
            ${extraRows}
            <tr class="sub">
                <td colspan="2" class="r">부가사용료 소계</td>
                <td class="r">${fmtWSigned(t.extraSub)}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-sec-title" style="color:#b91c1c;background:#fef2f2;border-left-color:#f87171">4. 할인금액</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th style="width:160px">항목명</th>
                <th>설명</th>
                <th class="r" style="width:140px">할인금액 (원)</th>
            </tr>
        </thead>
        <tbody>
            ${discountRows}
            <tr class="sub" style="color:#b91c1c">
                <td colspan="2" class="r">할인금액 소계</td>
                <td class="r">${t.discountSub > 0 ? '-' + fmt(t.discountSub) + '원' : '0원'}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-total-box">
        <div class="pdf-total-rows">
            <div class="pdf-total-label">인력 소계</div>
            <div class="pdf-total-value">${fmtW(t.personnelSub)}</div>
            <div class="pdf-total-label">장비 소계</div>
            <div class="pdf-total-value">${fmtW(t.equipmentSub)}</div>
            <div class="pdf-total-label">부가사용료 소계</div>
            <div class="pdf-total-value">${fmtWSigned(t.extraSub)}</div>
            <div class="pdf-total-label">할인금액</div>
            <div class="pdf-total-value">${t.discountSub > 0 ? '-' + fmt(t.discountSub) + '원' : '0원'}</div>
            <div class="pdf-total-label" style="font-weight:700">공급가액</div>
            <div class="pdf-total-value" style="font-weight:700">${fmtWSigned(t.supply)}</div>
            ${vatRow}
        </div>
        <div class="pdf-grand-line">
            <span class="pdf-grand-label">총 합계금액</span>
            <span class="pdf-grand-value">${fmtWSigned(t.total)}</span>
        </div>
    </div>

    <div class="pdf-bank-info">
        <span class="pdf-bank-label">입금 계좌</span>
        <span class="pdf-bank-detail">카카오뱅크 &nbsp;3333-03-1709903 &nbsp;|&nbsp; 예금주: 윤광덕</span>
    </div>

    <div class="pdf-footer">
        본 견적서는 ${fmtDate(today)} 기준으로 작성되었습니다. &nbsp;|&nbsp;
        부가가치세 ${state.vatApplied ? '포함 (공급가액의 10%)' : '미적용'}.<br>
        본 견적서의 유효기간은 발행일로부터 30일이며, 이후 가격이 변동될 수 있습니다.
    </div>`;
}

// ===== Payment Receipt PDF HTML Builder =====
function buildPaymentReceiptHTML() {
    const pi = state.projectInfo;
    const pm = state.payments;
    const t = calcPaymentTotals();

    const fmtDate = d => d ? d.replace(/-/g, '.') : '-';
    const hasAmount = v => v !== '' && v !== null && v !== undefined;

    const personnelRows = pm.personnel.length === 0
        ? `<tr class="empty"><td colspan="8">지급 내역 없음</td></tr>`
        : pm.personnel.map(p => {
            const amt = paymentPersonnelAmount(p);
            return `<tr>
            <td>${p.name || '-'}</td>
            <td>${p.position || '-'}</td>
            <td>${p.payMethod || '-'}</td>
            <td class="r">${hasAmount(p.unitPrice) ? fmt(p.unitPrice) : '-'}</td>
            <td class="r">${p.days || '-'}</td>
            <td class="r">${amt ? fmtW(amt) : '-'}</td>
            <td class="r">${amt ? fmtW(paymentPersonnelTax(amt)) : '-'}</td>
            <td class="r">${amt ? fmtW(paymentPersonnelNet(amt)) : '-'}</td>
          </tr>`;
        }).join('');

    const rentalRows = pm.rental.length === 0
        ? `<tr class="empty"><td colspan="5">지급 내역 없음</td></tr>`
        : pm.rental.map(r => `<tr>
            <td>${r.company || '-'}</td>
            <td>${r.description || '-'}</td>
            <td class="r">${hasAmount(r.amount) ? fmtW(r.amount) : '-'}</td>
            <td class="r">${hasAmount(r.amount) ? fmtW(paymentRentalVat(r.amount)) : '-'}</td>
            <td class="r">${hasAmount(r.amount) ? fmtW(paymentRentalTotal(r.amount)) : '-'}</td>
          </tr>`).join('');

    const today = pm.date || new Date().toISOString().split('T')[0];

    return `
    <div class="pdf-header">
        <div class="pdf-title">지 &nbsp; 급 &nbsp; 영 &nbsp; 수 &nbsp; 증</div>
        <div class="pdf-subtitle">Payment Receipt</div>
        <div class="pdf-header-line"></div>
    </div>

    <div class="pdf-info-box">
        <div class="pdf-info-row">
            <span class="pdf-info-key">행사명</span>
            <span class="pdf-info-val">${pi.eventName || '-'}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">지급일자</span>
            <span class="pdf-info-val">${fmtDate(pm.date)}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">고객명</span>
            <span class="pdf-info-val">${pi.clientName || '-'}</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">담당자</span>
            <span class="pdf-info-val">${pi.managerName || '-'}</span>
        </div>
    </div>

    <div class="pdf-sec-title">1. 개인별 지급 내역 (원천징수 3.3% 공제)</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th style="width:65px">성명</th>
                <th style="width:65px">직책</th>
                <th style="width:70px">지급방식</th>
                <th class="r" style="width:80px">기준금액</th>
                <th class="r" style="width:55px">세부일수</th>
                <th class="r" style="width:90px">지급액</th>
                <th class="r" style="width:95px">원천징수세액(3.3%)</th>
                <th class="r" style="width:90px">실지급액</th>
            </tr>
        </thead>
        <tbody>
            ${personnelRows}
            <tr class="sub">
                <td colspan="5" class="r">개인별 지급 소계</td>
                <td class="r">${fmtW(t.personnelGross)}</td>
                <td class="r">${fmtW(t.personnelTax)}</td>
                <td class="r">${fmtW(t.personnelNet)}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-sec-title">2. 렌탈업체 지급 내역 (부가세 10% 가산)</div>
    <table class="pdf-tbl">
        <thead>
            <tr>
                <th style="width:100px">업체명</th>
                <th>설명</th>
                <th class="r" style="width:105px">공급가액</th>
                <th class="r" style="width:95px">부가세(10%)</th>
                <th class="r" style="width:115px">지급액(합계)</th>
            </tr>
        </thead>
        <tbody>
            ${rentalRows}
            <tr class="sub">
                <td colspan="2" class="r">렌탈업체 지급 소계</td>
                <td class="r">${fmtW(t.rentalSupply)}</td>
                <td class="r">${fmtW(t.rentalVat)}</td>
                <td class="r">${fmtW(t.rentalTotal)}</td>
            </tr>
        </tbody>
    </table>

    <div class="pdf-total-box">
        <div class="pdf-total-rows">
            <div class="pdf-total-label">개인별 지급 (실지급액 합계)</div>
            <div class="pdf-total-value">${fmtW(t.personnelNet)}</div>
            <div class="pdf-total-label">렌탈업체 지급 (부가세 포함 합계)</div>
            <div class="pdf-total-value">${fmtW(t.rentalTotal)}</div>
        </div>
        <div class="pdf-grand-line">
            <span class="pdf-grand-label">총 지급액</span>
            <span class="pdf-grand-value">${fmtW(t.grandTotal)}</span>
        </div>
    </div>

    <div class="pdf-info-box" style="margin-top:24px;">
        <div class="pdf-info-row">
            <span class="pdf-info-key">지급인</span>
            <span class="pdf-info-val">${pi.managerName || '-'} &nbsp; (인)</span>
        </div>
        <div class="pdf-info-row">
            <span class="pdf-info-key">수령인 확인</span>
            <span class="pdf-info-val">&nbsp;</span>
        </div>
    </div>

    <div class="pdf-footer">
        본 지급영수증은 ${fmtDate(today)} 기준으로 작성되었습니다.<br>
        개인별 지급액은 사업소득 원천징수세율 3.3%(소득세 3% + 지방소득세 0.3%)를 공제한 실지급액이며,
        렌탈업체 지급액은 공급가액에 부가가치세 10%를 가산한 금액입니다.
    </div>`;
}

// ===== PDF Download =====
async function exportElementToPDF(el, filename, btn) {
    const origHTML = btn.innerHTML;
    btn.innerHTML = '&#9711; 생성 중...';
    btn.disabled = true;

    try {
        const canvas = await html2canvas(el, {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            logging: false,
            imageTimeout: 0
        });

        const { jsPDF } = window.jspdf;
        const A4_W = 210;
        const A4_H = 297;
        const mmPerPx = A4_W / canvas.width;
        const contentH = canvas.height * mmPerPx;

        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        if (contentH <= A4_H) {
            const img = canvas.toDataURL('image/jpeg', 0.92);
            pdf.addImage(img, 'JPEG', 0, 0, A4_W, contentH);
        } else {
            // Multi-page: slice canvas into A4 chunks
            const pageHpx = Math.floor(A4_H / mmPerPx);
            let offsetY = 0;

            while (offsetY < canvas.height) {
                if (offsetY > 0) pdf.addPage();

                const sliceH = Math.min(pageHpx, canvas.height - offsetY);
                const pageCanvas = document.createElement('canvas');
                pageCanvas.width = canvas.width;
                pageCanvas.height = sliceH;
                pageCanvas.getContext('2d').drawImage(
                    canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH
                );
                const img = pageCanvas.toDataURL('image/jpeg', 0.92);
                pdf.addImage(img, 'JPEG', 0, 0, A4_W, sliceH * mmPerPx);
                offsetY += pageHpx;
            }
        }

        pdf.save(filename);
        showToast('PDF가 다운로드되었습니다.');
    } catch (err) {
        console.error('PDF 생성 오류:', err);
        alert('PDF 생성 중 오류가 발생했습니다.\n브라우저 콘솔에서 오류 내용을 확인해 주세요.');
    } finally {
        btn.innerHTML = origHTML;
        btn.disabled = false;
    }
}

async function downloadPDF() {
    const btn = document.getElementById('pdf-download-btn');
    const el = document.getElementById('pdf-content');
    const pi = state.projectInfo;
    const name = (pi.eventName || '무대조명견적').replace(/[\\/:*?"<>|]/g, '_');
    const date = (pi.quoteDate || new Date().toISOString().split('T')[0]).replace(/-/g, '');
    await exportElementToPDF(el, `${name}_${date}.pdf`, btn);
}

async function downloadPaymentPDF() {
    const btn = document.getElementById('payment-pdf-download-btn');
    const el = document.getElementById('payment-pdf-content');
    const pi = state.projectInfo;
    const name = (pi.eventName || '지급영수증').replace(/[\\/:*?"<>|]/g, '_');
    const date = (state.payments.date || new Date().toISOString().split('T')[0]).replace(/-/g, '');
    await exportElementToPDF(el, `${name}_지급영수증_${date}.pdf`, btn);
}

// ===== Keyboard =====
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closePreview();
        closePaymentPreview();
    }
});

// ===== Init on Load =====
document.addEventListener('DOMContentLoaded', () => {
    loadFromStorage();

    // Default today's date for quote date if empty
    if (!state.projectInfo.quoteDate) {
        state.projectInfo.quoteDate = new Date().toISOString().split('T')[0];
    }

    initForm();

    // Auto-save indicator on any input
    document.body.addEventListener('input', () => {
        // Debounced toast removed to avoid noise — storage saves silently
    });
});
