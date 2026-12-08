/**
 * BỘ CÔNG CỤ ĐỐI SOÁT SAO KÊ NGÂN HÀNG ↔ ĐƠN HÀNG / CÔNG NỢ ZALO TRÊN GOOGLE SHEETS
 * Hỗ trợ: MB Bank, Vietcombank (VCB), Techcombank (TCB), ACB
 *
 * Cấu trúc 3 trang tính (Sheets):
 * 1. DonHang       : [Mã đơn, Khách hàng, SĐT, Số tiền đơn, Ngày đơn, Đã thu, Còn nợ, Trạng thái, Mã GD khớp]
 * 2. SaoKe         : [Mã GD, Ngân hàng, Ngày GD, Số tiền ghi có, Nội dung chuyển khoản]
 * 3. KetQuaDoiSoat : [Mã GD, Ngân hàng, Ngày GD, Số tiền, Nội dung, Mã đơn khớp, Khách hàng, Cách khớp, Chênh lệch, Trạng thái, Ghi chú]
 */

var SHEET_NAMES = {
  DON_HANG: 'DonHang',
  SAO_KE: 'SaoKe',
  KET_QUA: 'KetQuaDoiSoat'
};

var ORDER_PREFIXES = ['DH', 'DON', 'HD', 'ORD', 'SO', 'INV'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚡ Đối soát Sao kê')
    .addItem('1. Chạy đối soát Sao kê ↔ Đơn hàng', 'runReconciliationSheet')
    .addItem('2. Tạo dữ liệu mẫu (20 đơn + 25 giao dịch MB/VCB/TCB/ACB)', 'seedSampleDataSheets')
    .addSeparator()
    .addItem('3. Xóa kết quả đối soát cũ', 'clearReconciliationResultSheet')
    .addToUi();
}

/**
 * Bỏ dấu tiếng Việt và chuyển đ/Đ -> d/D
 */
function stripVietnameseDiacritics(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function normalizeText(str) {
  return stripVietnameseDiacritics(str)
    .toUpperCase()
    .replace(/[^A-Z0-9+]+/g, ' ')
    .trim();
}

function parseAmount(raw) {
  if (typeof raw === 'number') {
    return isFinite(raw) ? Math.round(raw) : 0;
  }
  if (raw === null || raw === undefined) return 0;

  var text = String(raw).trim();
  if (!text) return 0;

  var isNegative = /^-/.test(text) || /\(.*\)/.test(text);
  text = text.replace(/VND|VNĐ|đ|₫|\+|\s|\(|\)/gi, '').replace(/^-/, '');

  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})$/.test(text)) {
    text = text.split(',')[0].replace(/\./g, '');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})$/.test(text)) {
    text = text.split('.')[0].replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '');
  } else if (/^\d{1,3}(,\d{3})+$/.test(text)) {
    text = text.replace(/,/g, '');
  } else if (/^\d+[.,]\d{1,2}$/.test(text)) {
    text = text.split(/[.,]/)[0];
  } else {
    text = text.replace(/[^0-9]/g, '');
  }

  var parsed = parseInt(text, 10);
  if (isNaN(parsed)) return 0;
  return isNegative ? -parsed : parsed;
}

function parseVNDate(raw) {
  if (!raw) return '';
  if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
    var y = raw.getFullYear();
    var m = ('0' + (raw.getMonth() + 1)).slice(-2);
    var d = ('0' + raw.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }

  var str = String(raw).trim();
  if (!str) return '';
  var datePart = str.split(/\s+/)[0];

  var match = datePart.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    return match[1] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[3]).slice(-2);
  }

  match = datePart.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) {
    return match[3] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[1]).slice(-2);
  }

  return '';
}

function daysBetween(dateA, dateB) {
  var normA = parseVNDate(dateA);
  var normB = parseVNDate(dateB);
  if (!normA || !normB) return Infinity;
  var partsA = normA.split('-');
  var partsB = normB.split('-');
  var utcA = Date.UTC(Number(partsA[0]), Number(partsA[1]) - 1, Number(partsA[2]));
  var utcB = Date.UTC(Number(partsB[0]), Number(partsB[1]) - 1, Number(partsB[2]));
  return Math.round(Math.abs(utcA - utcB) / 86400000);
}

function normalizeOrderCode(rawCode) {
  if (!rawCode) return '';
  return stripVietnameseDiacritics(rawCode)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function extractOrderCodes(description, knownOrderIds) {
  if (!description) return [];
  knownOrderIds = knownOrderIds || [];
  var ascii = stripVietnameseDiacritics(description).toUpperCase();
  var found = [];

  function addUnique(val) {
    if (val && found.indexOf(val) === -1) found.push(val);
  }

  for (var i = 0; i < knownOrderIds.length; i++) {
    var normId = normalizeOrderCode(knownOrderIds[i]);
    if (!normId) continue;
    var prefixMatch = normId.match(/^([A-Z]+)(\d+)$/);
    if (prefixMatch) {
      var pattern = new RegExp('(?:^|[^A-Z0-9])' + prefixMatch[1] + '[-_.\\s#]*' + prefixMatch[2] + '(?=$|[^0-9])', 'i');
      if (pattern.test(ascii)) addUnique(normId);
    } else if (ascii.indexOf(normId) !== -1) {
      addUnique(normId);
    }
  }

  var regex = new RegExp('(?:^|[^A-Z0-9])(' + ORDER_PREFIXES.join('|') + ')[-_.\\s#]*(\\d{3,8})(?=$|[^0-9])', 'gi');
  var match;
  while ((match = regex.exec(ascii)) !== null) {
    var pfx = match[1].toUpperCase();
    var num = match[2];
    var dhCandidate = 'DH' + num;
    var hasDh = knownOrderIds.some(function(k) { return normalizeOrderCode(k) === dhCandidate; });
    if (pfx === 'DON' && hasDh) {
      addUnique(dhCandidate);
    } else {
      addUnique(pfx + num);
    }
  }

  return found;
}

function normalizePhone(raw) {
  if (!raw) return '';
  var digits = String(raw).replace(/[^0-9+]/g, '');
  if (digits.indexOf('+84') === 0) {
    digits = '0' + digits.slice(3);
  } else if (digits.indexOf('84') === 0 && digits.length === 11) {
    digits = '0' + digits.slice(2);
  }
  digits = digits.replace(/[^0-9]/g, '');
  return /^0[35789]\d{8}$/.test(digits) ? digits : '';
}

function extractPhones(text) {
  if (!text) return [];
  var str = String(text);
  var found = [];
  var regex = /(?:^|[^0-9])((?:\+?84|0)[35789]\d{8})(?=$|[^0-9])/g;
  var match;
  while ((match = regex.exec(str)) !== null) {
    var norm = normalizePhone(match[1]);
    if (norm && found.indexOf(norm) === -1) found.push(norm);
  }
  return found;
}

function detectBankFormat(row) {
  var explicit = stripVietnameseDiacritics(row.bank || '').toUpperCase().trim();
  if (explicit.indexOf('MB') !== -1) return 'MB';
  if (explicit.indexOf('VCB') !== -1 || explicit.indexOf('VIETCOMBANK') !== -1) return 'VCB';
  if (explicit.indexOf('TCB') !== -1 || explicit.indexOf('TECHCOMBANK') !== -1) return 'TCB';
  if (explicit.indexOf('ACB') !== -1) return 'ACB';

  var txId = stripVietnameseDiacritics(row.txId || '').toUpperCase();
  var desc = stripVietnameseDiacritics(row.description || '').toUpperCase();

  if (txId.indexOf('ACB') === 0 || desc.indexOf('ACB.') !== -1) return 'ACB';
  if (txId.indexOf('VCB') === 0 || /^\d{4}\.\d+/.test(txId) || desc.indexOf('MBVCB.') === 0) return 'VCB';
  if (txId.indexOf('TCB') === 0 || desc.indexOf('TECHCOMBANK') !== -1) return 'TCB';
  if (txId.indexOf('FT') === 0 || desc.indexOf('MBBANK') !== -1) return 'MB';

  return explicit || 'OTHER';
}

/**
 * Thuật toán đối soát trung tâm (đồng bộ 100% với src/reconcile.mjs)
 */
function reconcileData(rawOrders, rawStatements, options) {
  options = options || {};
  var dateWindowDays = options.dateWindowDays !== undefined ? options.dateWindowDays : 3;

  var orders = rawOrders.map(function(o, idx) {
    var rawId = o.orderId || ('DH' + (1000 + idx));
    return {
      orderId: String(rawId).trim(),
      normId: normalizeOrderCode(rawId),
      customerName: String(o.customerName || '').trim(),
      normName: normalizeText(o.customerName || ''),
      phone: normalizePhone(o.phone || ''),
      amount: parseAmount(o.amount || 0),
      orderDate: parseVNDate(o.orderDate || ''),
      paidAmount: 0,
      matchedTxIds: [],
      matchMethods: []
    };
  });

  var knownOrderIds = orders.map(function(o) { return o.orderId; });
  var orderByNormId = {};
  orders.forEach(function(o) { orderByNormId[o.normId] = o; });

  var seenTxIds = {};
  var seenFingerprints = {};
  var results = [];

  for (var i = 0; i < rawStatements.length; i++) {
    var rawTx = rawStatements[i];
    var txId = String(rawTx.txId || ('GD-' + (i + 1))).trim();
    var bank = detectBankFormat(rawTx);
    var txDate = parseVNDate(rawTx.txDate || '');
    var amount = parseAmount(rawTx.amount || 0);
    var description = String(rawTx.description || '').trim();
    var normDesc = normalizeText(description);

    var extractedCodes = extractOrderCodes(description, knownOrderIds);
    var extractedPhones = extractPhones(description);

    var txIdKey = txId ? (bank + ':' + txId.toUpperCase()) : '';
    var fingerprint = bank + '|' + txDate + '|' + amount + '|' + normDesc;

    if ((txIdKey && seenTxIds[txIdKey]) || seenFingerprints[fingerprint]) {
      results.push({
        txId: txId,
        bank: bank,
        txDate: txDate,
        amount: amount,
        description: description,
        matchedOrderId: extractedCodes[0] || '',
        matchedCustomer: '',
        matchMethodLabel: 'Trùng dòng sao kê',
        diffAmount: 0,
        status: 'TRUNG_GIAO_DICH',
        statusLabel: 'Chuyển trùng',
        note: 'Trùng mã giao dịch ngân hàng (' + txId + ')'
      });
      continue;
    }

    if (txIdKey) seenTxIds[txIdKey] = true;
    seenFingerprints[fingerprint] = true;

    var matchedOrder = null;
    var matchMethod = '';
    var matchMethodLabel = '';

    // Ưu tiên 1: Khớp theo mã đơn hàng
    for (var c = 0; c < extractedCodes.length; c++) {
      var candidate = orderByNormId[normalizeOrderCode(extractedCodes[c])];
      if (candidate) {
        matchedOrder = candidate;
        matchMethod = 'MA_DON';
        matchMethodLabel = 'Mã đơn (' + candidate.orderId + ')';
        break;
      }
    }

    // Ưu tiên 2: Khớp theo số điện thoại
    if (!matchedOrder && extractedPhones.length > 0) {
      for (var p = 0; p < extractedPhones.length; p++) {
        var phone = extractedPhones[p];
        var phoneCandidates = orders.filter(function(o) { return o.phone === phone; });
        if (phoneCandidates.length > 0) {
          var exactUnpaid = phoneCandidates.filter(function(o) {
            return (o.amount - o.paidAmount === amount) && (o.paidAmount < o.amount);
          })[0];
          var anyUnpaid = phoneCandidates.filter(function(o) { return o.paidAmount < o.amount; })[0];
          matchedOrder = exactUnpaid || anyUnpaid || phoneCandidates[0];
          matchMethod = 'SDT';
          matchMethodLabel = 'SĐT (' + phone + ')';
          break;
        }
      }
    }

    // Ưu tiên 3: Khớp chính xác số tiền + khung ngày (±3 ngày)
    if (!matchedOrder && extractedCodes.length === 0) {
      var amountCandidates = orders.filter(function(o) {
        var remaining = o.amount - o.paidAmount;
        var amountMatches = (remaining === amount) || (o.paidAmount === 0 && o.amount === amount);
        return amountMatches && (daysBetween(txDate, o.orderDate) <= dateWindowDays);
      });

      if (amountCandidates.length > 0) {
        matchedOrder = amountCandidates[0];
        var diffDays = daysBetween(txDate, matchedOrder.orderDate);
        matchMethod = 'TIEN_NGAY';
        matchMethodLabel = 'Khớp tiền + ngày (±' + diffDays + ' ngày)';
      }
    }

    if (!matchedOrder) {
      results.push({
        txId: txId,
        bank: bank,
        txDate: txDate,
        amount: amount,
        description: description,
        matchedOrderId: '',
        matchedCustomer: '',
        matchMethodLabel: 'Không tìm thấy đơn',
        diffAmount: amount,
        status: 'CHUA_KHOP',
        statusLabel: 'Chưa khớp',
        note: extractedCodes.length > 0
          ? ('Có mã ' + extractedCodes.join(', ') + ' nhưng không có trong sheet DonHang')
          : 'Không tìm thấy mã đơn, SĐT hoặc đơn khớp tiền trong khung ngày'
      });
      continue;
    }

    if (matchedOrder.paidAmount >= matchedOrder.amount) {
      results.push({
        txId: txId,
        bank: bank,
        txDate: txDate,
        amount: amount,
        description: description,
        matchedOrderId: matchedOrder.orderId,
        matchedCustomer: matchedOrder.customerName,
        matchMethodLabel: matchMethodLabel,
        diffAmount: amount,
        status: 'TRUNG_GIAO_DICH',
        statusLabel: 'Chuyển trùng',
        note: 'Đơn ' + matchedOrder.orderId + ' đã thu đủ từ GD trước (' + matchedOrder.matchedTxIds.join(', ') + ')'
      });
      continue;
    }

    var prevPaid = matchedOrder.paidAmount;
    matchedOrder.paidAmount += amount;
    matchedOrder.matchedTxIds.push(txId);
    matchedOrder.matchMethods.push(matchMethod);

    var diffAmount = matchedOrder.paidAmount - matchedOrder.amount;
    var status = '';
    var statusLabel = '';
    var note = '';

    if (diffAmount === 0) {
      status = 'KHOP_DU';
      statusLabel = 'Khớp đủ';
      note = prevPaid > 0
        ? ('Thu nốt phần còn thiếu đơn ' + matchedOrder.orderId)
        : ('Khớp 100% đơn ' + matchedOrder.orderId + ' qua ' + matchMethodLabel);
    } else if (diffAmount < 0) {
      status = 'THANH_TOAN_MOT_PHAN';
      statusLabel = 'Thiếu tiền (Một phần)';
      note = 'Khách chuyển thiếu ' + Math.abs(diffAmount).toLocaleString('vi-VN') + 'đ';
    } else {
      status = 'THUA_TIEN';
      statusLabel = 'Thừa tiền';
      note = 'Khách chuyển thừa ' + diffAmount.toLocaleString('vi-VN') + 'đ';
    }

    results.push({
      txId: txId,
      bank: bank,
      txDate: txDate,
      amount: amount,
      description: description,
      matchedOrderId: matchedOrder.orderId,
      matchedCustomer: matchedOrder.customerName,
      matchMethodLabel: matchMethodLabel,
      diffAmount: diffAmount,
      status: status,
      statusLabel: statusLabel,
      note: note
    });
  }

  return {
    results: results,
    orders: orders
  };
}

/**
 * Đọc dữ liệu từ sheet DonHang & SaoKe, ghi kết quả ra KetQuaDoiSoat và tô màu trạng thái
 */
function runReconciliationSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var orderSheet = ss.getSheetByName(SHEET_NAMES.DON_HANG);
  var statementSheet = ss.getSheetByName(SHEET_NAMES.SAO_KE);

  if (!orderSheet || !statementSheet) {
    SpreadsheetApp.getUi().alert(
      'Chưa có đủ sheet DonHang và SaoKe. Hãy bấm menu "2. Tạo dữ liệu mẫu" để khởi tạo cấu trúc bảng.'
    );
    return;
  }

  var orderRows = orderSheet.getDataRange().getValues();
  var statementRows = statementSheet.getDataRange().getValues();

  var rawOrders = [];
  for (var i = 1; i < orderRows.length; i++) {
    if (!orderRows[i][0]) continue;
    rawOrders.push({
      rowIndex: i + 1,
      orderId: orderRows[i][0],
      customerName: orderRows[i][1],
      phone: orderRows[i][2],
      amount: orderRows[i][3],
      orderDate: orderRows[i][4]
    });
  }

  var rawStatements = [];
  for (var j = 1; j < statementRows.length; j++) {
    if (!statementRows[j][0] && !statementRows[j][3]) continue;
    rawStatements.push({
      txId: statementRows[j][0],
      bank: statementRows[j][1],
      txDate: statementRows[j][2],
      amount: statementRows[j][3],
      description: statementRows[j][4]
    });
  }

  var report = reconcileData(rawOrders, rawStatements, { dateWindowDays: 3 });

  // Cập nhật cột Đã thu, Còn nợ, Trạng thái, Mã GD trên sheet DonHang
  var orderUpdates = report.orders.map(function(o) {
    var remaining = Math.max(0, o.amount - o.paidAmount);
    var statusText = 'Chưa thanh toán';
    if (o.paidAmount === o.amount && o.amount > 0) statusText = 'Đã thu đủ';
    else if (o.paidAmount > 0 && o.paidAmount < o.amount) statusText = 'Thiếu ' + remaining.toLocaleString('vi-VN') + 'đ';
    else if (o.paidAmount > o.amount) statusText = 'Thừa ' + (o.paidAmount - o.amount).toLocaleString('vi-VN') + 'đ';

    return [o.paidAmount, remaining, statusText, o.matchedTxIds.join(', ')];
  });

  if (orderUpdates.length > 0) {
    orderSheet.getRange(2, 6, orderUpdates.length, 4).setValues(orderUpdates);
    orderSheet.getRange(2, 4, orderUpdates.length, 3).setNumberFormat('#,##0');
  }

  // Ghi bảng KetQuaDoiSoat
  var resultSheet = ss.getSheetByName(SHEET_NAMES.KET_QUA);
  if (!resultSheet) {
    resultSheet = ss.insertSheet(SHEET_NAMES.KET_QUA);
  } else {
    resultSheet.clear();
  }

  var headers = [
    'Mã GD', 'Ngân hàng', 'Ngày GD', 'Số tiền ghi có', 'Nội dung chuyển khoản',
    'Mã đơn khớp', 'Khách hàng', 'Cách khớp', 'Chênh lệch', 'Trạng thái', 'Ghi chú đối soát'
  ];
  var outputRows = [headers];
  var bgColors = [['#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A']];

  report.results.forEach(function(r) {
    outputRows.push([
      r.txId, r.bank, r.txDate, r.amount, r.description,
      r.matchedOrderId, r.matchedCustomer, r.matchMethodLabel, r.diffAmount, r.statusLabel, r.note
    ]);

    var rowColor = '#FFFFFF';
    if (r.status === 'KHOP_DU') rowColor = '#ECFDF5';
    else if (r.status === 'THANH_TOAN_MOT_PHAN' || r.status === 'THUA_TIEN') rowColor = '#FFFBEB';
    else if (r.status === 'TRUNG_GIAO_DICH') rowColor = '#F5F3FF';
    else if (r.status === 'CHUA_KHOP') rowColor = '#FFF1F2';

    var rowBg = [];
    for (var k = 0; k < 11; k++) rowBg.push(rowColor);
    bgColors.push(rowBg);
  });

  resultSheet.getRange(1, 1, outputRows.length, headers.length).setValues(outputRows);
  resultSheet.getRange(1, 1, bgColors.length, headers.length).setBackgrounds(bgColors);
  resultSheet.getRange(1, 1, 1, headers.length).setFontColor('#FFFFFF').setFontWeight('bold');
  if (outputRows.length > 1) {
    resultSheet.getRange(2, 4, outputRows.length - 1, 1).setNumberFormat('#,##0');
    resultSheet.getRange(2, 9, outputRows.length - 1, 1).setNumberFormat('#,##0');
  }
  resultSheet.setFrozenRows(1);
  resultSheet.autoResizeColumns(1, headers.length);

  ss.setActiveSheet(resultSheet);
}

/**
 * Tạo dữ liệu mẫu 20 đơn hàng Zalo + 25 giao dịch MB/VCB/TCB/ACB để chủ shop chạy thử ngay
 */
function seedSampleDataSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var orderSheet = ss.getSheetByName(SHEET_NAMES.DON_HANG) || ss.insertSheet(SHEET_NAMES.DON_HANG);
  var statementSheet = ss.getSheetByName(SHEET_NAMES.SAO_KE) || ss.insertSheet(SHEET_NAMES.SAO_KE);

  orderSheet.clear();
  statementSheet.clear();

  var orderData = [
    ['Mã đơn', 'Khách hàng', 'SĐT', 'Số tiền đơn', 'Ngày đơn', 'Đã thu', 'Còn nợ', 'Trạng thái', 'Mã GD khớp'],
    ['DH1001', 'Nguyễn Thị Mai (Sỉ Q7)', '0912345001', 1450000, '2026-11-25', 0, 1450000, 'Chưa thanh toán', ''],
    ['DH1002', 'Trần Văn Hùng', '0987654002', 680000, '2026-11-25', 0, 680000, 'Chưa thanh toán', ''],
    ['DH1003', 'Lê Hoàng Lan', '0903112003', 2350000, '2026-11-25', 0, 2350000, 'Chưa thanh toán', ''],
    ['DH1004', 'Phạm Minh Tuấn', '0978223004', 920000, '2026-11-25', 0, 920000, 'Chưa thanh toán', ''],
    ['DH1005', 'Đặng Thu Hà', '0935441005', 1200000, '2026-11-25', 0, 1200000, 'Chưa thanh toán', ''],
    ['DH1006', 'Vũ Đức Thắng', '0966778006', 3100000, '2026-11-26', 0, 3100000, 'Chưa thanh toán', ''],
    ['DH1007', 'Hoàng Bích Ngọc', '0918990007', 540000, '2026-11-26', 0, 540000, 'Chưa thanh toán', ''],
    ['DH1008', 'Bùi Thanh Sơn', '0944556008', 1750000, '2026-11-26', 0, 1750000, 'Chưa thanh toán', ''],
    ['DH1009', 'Ngô Kim Ngân', '0389112009', 890000, '2026-11-26', 0, 890000, 'Chưa thanh toán', ''],
    ['DH1010', 'Dương Quốc Bảo', '0356789010', 4200000, '2026-11-26', 0, 4200000, 'Chưa thanh toán', ''],
    ['DH1011', 'Lý Thanh Tâm', '0703445011', 1150000, '2026-11-26', 0, 1150000, 'Chưa thanh toán', ''],
    ['DH1012', 'Trịnh Gia Huy', '0798123012', 760000, '2026-11-27', 0, 760000, 'Chưa thanh toán', ''],
    ['DH1013', 'Đỗ Phương Thảo', '0834567013', 2800000, '2026-11-27', 0, 2800000, 'Chưa thanh toán', ''],
    ['DH1014', 'Hồ Anh Khoa', '0868901014', 630000, '2026-11-27', 0, 630000, 'Chưa thanh toán', ''],
    ['DH1015', 'Phan Mỹ Linh', '0582345015', 1950000, '2026-11-27', 0, 1950000, 'Chưa thanh toán', ''],
    ['DH1016', 'Võ Thành Đạt', '0919887016', 1580000, '2026-11-27', 0, 1580000, 'Chưa thanh toán', ''],
    ['DH1017', 'Đinh Ngọc Ánh', '0972334017', 3450000, '2026-11-27', 0, 3450000, 'Chưa thanh toán', ''],
    ['DH1018', 'Lương Văn Hải', '0908765018', 490000, '2026-11-27', 0, 490000, 'Chưa thanh toán', ''],
    ['DH1019', 'Cao Tuyết Trinh', '0932119019', 2150000, '2026-11-27', 0, 2150000, 'Chưa thanh toán', ''],
    ['DH1020', 'Tạ Minh Quân', '0961234020', 1320000, '2026-11-27', 0, 1320000, 'Chưa thanh toán', '']
  ];

  var statementData = [
    ['Mã GD', 'Ngân hàng', 'Ngày GD', 'Số tiền ghi có', 'Nội dung chuyển khoản'],
    ['FT2632910001', 'MB', '2026-11-25', 1450000, 'MBVCB.78101.NGUYEN THI MAI chuyen tien DH1001'],
    ['5213.90002', 'VCB', '2026-11-25', 680000, 'IBFT TRAN VAN HUNG thanh toan đh-1002'],
    ['TCB261125003', 'TCB', '2026-11-25', 2350000, 'LE HOANG LAN ck đơn 1003 hang si'],
    ['ACB.882004', 'ACB', '2026-11-25', 920000, 'ACB-GD-882004 PHAM MINH TUAN TT DH 1004'],
    ['FT2632910005', 'MB', '2026-11-25', 1200000, 'DANG THU HA ck DH1005'],
    ['5213.90006', 'VCB', '2026-11-26', 3100000, 'MBVCB.88912.VU DUC THANG tt DH1006'],
    ['TCB261126007', 'TCB', '2026-11-26', 540000, 'HOANG BICH NGOC chuyen khoan DH1007'],
    ['ACB.882008', 'ACB', '2026-11-26', 1750000, 'BUI THANH SON thanh toan DH#1008'],
    ['FT2633010009', 'MB', '2026-11-26', 890000, 'MBVCB.99102.0389112009.NGO KIM NGAN ck tien hang'],
    ['5213.90010', 'VCB', '2026-11-26', 1150000, 'LY THANH TAM sdt 0703445011 thanh toan'],
    ['TCB261127011', 'TCB', '2026-11-27', 760000, 'Khach +84798123012 ck mua hang zalo'],
    ['ACB.882012', 'ACB', '2026-11-27', 630000, 'HO ANH KHOA chuyen khoan tien hang'],
    ['FT2633110013', 'MB', '2026-11-27', 1950000, 'PHAN MY LINH ck lay hang dot 2'],
    ['5213.90014', 'VCB', '2026-11-27', 490000, 'LUONG VAN HAI chuyen tien'],
    ['TCB261126015', 'TCB', '2026-11-26', 2000000, 'DUONG QUOC BAO coc truoc DH1010'],
    ['ACB.882016', 'ACB', '2026-11-27', 1800000, 'DO PHUONG THAO ck truoc mot phan DH1013'],
    ['FT2633110017', 'MB', '2026-11-27', 1650000, 'VO THANH DAT ck DH1016 luon ship'],
    ['5213.90018', 'VCB', '2026-11-27', 1450000, 'DINH NGOC ANH coc DH1017'],
    ['TCB261127019', 'TCB', '2026-11-27', 2000000, 'DINH NGOC ANH tt not DH1017'],
    ['FT2632910005', 'MB', '2026-11-25', 1200000, 'DANG THU HA ck DH1005'],
    ['ACB.882021', 'ACB', '2026-11-26', 1200000, 'DANG THU HA ck lai DH1005 do tuong loi mang'],
    ['FT2633110022', 'MB', '2026-11-27', 520000, 'NGUYEN VAN X ck tien hang le'],
    ['5213.90023', 'VCB', '2026-11-27', 1100000, 'TRAN THI Y thanh toan DH9999'],
    ['TCB261127024', 'TCB', '2026-11-27', 350000, 'Chuyen khoan mua ao khoac'],
    ['ACB.882025', 'ACB', '2026-11-27', 2750000, 'CTY TNHH MTV MINH PHAT tam ung']
  ];

  orderSheet.getRange(1, 1, orderData.length, orderData[0].length).setValues(orderData);
  orderSheet.getRange(1, 1, 1, orderData[0].length).setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold');
  orderSheet.setFrozenRows(1);

  statementSheet.getRange(1, 1, statementData.length, statementData[0].length).setValues(statementData);
  statementSheet.getRange(1, 1, 1, statementData[0].length).setBackground('#1E3A8A').setFontColor('#FFFFFF').setFontWeight('bold');
  statementSheet.setFrozenRows(1);

  runReconciliationSheet();
}

function clearReconciliationResultSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var resultSheet = ss.getSheetByName(SHEET_NAMES.KET_QUA);
  if (resultSheet) resultSheet.clear();
}
