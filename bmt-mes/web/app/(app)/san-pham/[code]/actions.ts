'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { parseNum } from '@/lib/format';
import { readParams } from '@/lib/spec';
import { submitForApproval } from '@/lib/notify';
import { createClient } from '@/lib/supabase/server';

const back = (code: string, kind: 'ok' | 'err', msg: string, v?: string) =>
  redirect(`/san-pham/${encodeURIComponent(code)}?${v ? `v=${v}&` : ''}${kind}=${encodeURIComponent(msg)}`);

export async function updateSpec(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const p = readParams(form);
  if (typeof p === 'string') back(code, 'err', p, spec);
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('update_spec_draft', { p_spec: spec, p });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', 'Đã lưu thông số và tính lại định mức', spec);
}

export async function saveBomLine(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const qty = parseNum(form.get('qty')); const loss = parseNum(form.get('loss')); const startup = parseNum(form.get('startup'));
  if (qty === null || Number.isNaN(qty) || qty <= 0) back(code, 'err', 'Định mức phải lớn hơn 0', spec);
  if (loss !== null && (Number.isNaN(loss) || loss < 0 || loss >= 100)) back(code, 'err', 'Hao hụt (%) phải từ 0 đến dưới 100', spec);
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('save_bom_line', {
    p_spec: spec, p_material_code: String(form.get('material_code') ?? '').split(' · ')[0].trim(), p_basis: String(form.get('basis') ?? 'KM'),
    p_qty: qty, p_loss: loss === null ? null : loss / 100, p_startup: startup ?? 0, p_operation: String(form.get('operation') ?? ''),
  });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', 'Đã lưu dòng BOM', spec);
}

export async function deleteBomLine(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('delete_bom_line', { p_line: String(form.get('line_id')) });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', 'Đã xóa dòng BOM', spec);
}

export async function submitSpec(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id')); const version = String(form.get('version'));
  // Mọi thay đổi spec đi quy trình đầy đủ (đã bỏ quy trình "thay đổi nhỏ")
  const { error } = await submitForApproval('SPEC_NEW', spec, `SPEC ${code} v${version}`, 'Phát hành spec + BOM');
  if (error) back(code, 'err', error.message, spec);
  revalidatePath('/', 'layout');
  back(code, 'ok', 'Đã gửi duyệt. Người duyệt bước đầu đã nhận thông báo.', spec);
}

export async function recordPilot(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const rdc = parseNum(form.get('rdc')); const kgkm = parseNum(form.get('kgkm')); const od = parseNum(form.get('od'));
  if (rdc === null || [rdc, kgkm, od].some((v) => Number.isNaN(v) || (v !== null && v <= 0))) back(code, 'err', 'Kết quả đo phải là số dương', spec);
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('record_pilot', { p_spec: spec, p_rdc: rdc, p_kgkm: kgkm, p_od: od });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', 'Đã lưu kết quả pilot', spec);
}

export async function saveDeviation(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const note = String(form.get('note') ?? '').trim();
  const supabase = await createClient();
  const { error } = await supabase.schema('master').from('product_specs').update({ rdc_deviation_note: note || null }).eq('id', spec);
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', note ? 'Đã lưu phiếu chấp nhận sai lệch' : 'Đã xóa phiếu chấp nhận sai lệch', spec);
}

export async function saveBunchNote(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const note = String(form.get('note') ?? '').trim();
  const supabase = await createClient();
  const { error } = await supabase.schema('master').from('product_specs').update({ multi_bunch_note: note || null }).eq('id', spec);
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', note ? 'Đã lưu xác nhận bện nhiều cấp' : 'Đã xóa xác nhận bện nhiều cấp', spec);
}

export async function newVersion(form: FormData) {
  const code = String(form.get('code'));
  const supabase = await createClient();
  const { data, error } = await supabase.schema('master').rpc('new_spec_version', {
    p_from: String(form.get('spec_id')), p_change_level: 'MAJOR',
  });
  if (error) back(code, 'err', error.message);
  // Phiên bản mới là bản nháp; sản phẩm vẫn dùng bản đã phát hành cho tới khi bản mới được duyệt
  back(code, 'ok', 'Đã tạo phiên bản nháp mới. Sửa thông số / BOM rồi gửi duyệt.', data as string);
}

// Quản trị hệ thống sửa spec / BOM đã phát hành hoặc đang duyệt (database kiểm core.is_admin, bắt buộc lý do, ghi nhật ký)
async function adminEdit(form: FormData, action: 'spec' | 'bom_save' | 'bom_delete', p: Record<string, unknown>, done: string) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const reason = String(form.get('reason') ?? '').trim();
  if (!reason) back(code, 'err', 'Ghi lý do sửa', spec);
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('admin_spec_edit', { p_spec: spec, p_action: action, p, p_reason: reason });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath('/san-pham', 'layout');
  back(code, 'ok', done, spec);
}

export async function adminUpdateSpec(form: FormData) {
  const p = readParams(form);
  if (typeof p === 'string') back(String(form.get('code')), 'err', p, String(form.get('spec_id')));
  await adminEdit(form, 'spec', p as Record<string, string>, 'Quản trị đã sửa thông số, định mức tính lại (ghi nhật ký can thiệp)');
}

export async function adminSaveBomLine(form: FormData) {
  const qty = parseNum(form.get('qty')); const loss = parseNum(form.get('loss')); const startup = parseNum(form.get('startup'));
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  if (qty === null || Number.isNaN(qty) || qty <= 0) back(code, 'err', 'Định mức phải lớn hơn 0', spec);
  if (loss !== null && (Number.isNaN(loss) || loss < 0 || loss >= 100)) back(code, 'err', 'Hao hụt (%) phải từ 0 đến dưới 100', spec);
  await adminEdit(form, 'bom_save', {
    material_code: String(form.get('material_code') ?? '').split(' · ')[0].trim(), basis: String(form.get('basis') ?? 'KM'),
    qty, loss: loss === null ? null : loss / 100, startup: startup ?? 0, operation: String(form.get('operation') ?? ''),
  }, 'Quản trị đã lưu dòng BOM');
}

export async function adminDeleteBomLine(form: FormData) {
  await adminEdit(form, 'bom_delete', { line_id: String(form.get('line_id')) }, 'Quản trị đã xóa dòng BOM');
}

// Quản trị hệ thống xóa một phiên bản spec (database chặn khi phiên bản đang được dùng hoặc là bản duy nhất)
export async function adminDeleteVersion(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const reason = String(form.get('reason') ?? '').trim();
  if (!reason) back(code, 'err', 'Ghi lý do xóa phiên bản', spec);
  if (form.get('confirm') !== 'on') back(code, 'err', 'Đánh dấu "Tôi hiểu phiên bản sẽ bị xóa hẳn" trước khi xóa', spec);
  const supabase = await createClient();
  const { data, error } = await supabase.schema('app').rpc('admin_spec_delete', { p_spec: spec, p_reason: reason });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath('/san-pham', 'layout');
  back(code, 'ok', `Đã xóa phiên bản ${data}. Bản sao nội dung lưu trong nhật ký can thiệp của Quản trị.`);
}

// Tạm tính: chuyển số đang nhập sang trang (tham số tam), trang gọi app.spec_preview tính trong giao dịch con rồi hủy – không lưu gì
export async function previewSpec(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const p = readParams(form);
  if (typeof p === 'string') back(code, 'err', p, spec);
  const reason = String(form.get('reason') ?? '').trim();
  const tam = encodeURIComponent(JSON.stringify({ ...(p as Record<string, unknown>), ...(reason ? { _reason: reason } : {}) }));
  redirect(`/san-pham/${encodeURIComponent(code)}?v=${spec}&tab=thong-so&tam=${tam}#tam-tinh`);
}

// Quản trị hệ thống đổi mã sản phẩm (database kiểm core.is_admin, mã IN HOA chưa ai dùng, bắt buộc lý do, ghi nhật ký)
export async function adminRenameProduct(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const reason = String(form.get('reason') ?? '').trim();
  const next = String(form.get('new_code') ?? '').trim().toUpperCase();
  if (!next) back(code, 'err', 'Nhập mã mới', spec);
  if (!reason) back(code, 'err', 'Ghi lý do đổi mã', spec);
  const supabase = await createClient();
  const { data, error } = await supabase.schema('app').rpc('admin_product_rename', { p_product: String(form.get('product_id')), p_new_code: next, p_reason: reason });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath('/', 'layout');
  back(String(data ?? next), 'ok', `Đã đổi mã ${code} → ${data ?? next}`, spec);
}

// Quản trị hệ thống lấy ruột dẫn của spec đang xem làm chuẩn cho mọi spec cùng mã lõi (database kiểm core.is_admin, ghi nhật ký)
export async function adminApplyConductor(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const reason = String(form.get('reason') ?? '').trim();
  if (!reason) back(code, 'err', 'Ghi lý do', spec);
  const supabase = await createClient();
  const { data, error } = await supabase.schema('app').rpc('admin_conductor_apply', { p_src: spec, p_reason: reason });
  if (error) back(code, 'err', error.message, spec);
  const r = (data ?? {}) as { count?: number; specs?: string };
  revalidatePath('/san-pham', 'layout');
  back(code, 'ok', r.count ? `Đã chuẩn hóa ruột dẫn ${r.count} spec: ${r.specs}` : 'Các mã cùng cỡ lõi đã đúng quy cách ruột dẫn này', spec);
}

// OD thực tế (đo) – TP KT/QA, QC, TP SX; khuôn ngoài vỏ tính theo OD thực tế khi đã đo
export async function setOdActual(form: FormData) {
  const code = String(form.get('code')); const spec = String(form.get('spec_id'));
  const od = parseNum(form.get('od'));
  if (od !== null && (Number.isNaN(od) || od <= 0)) back(code, 'err', 'OD thực tế phải là số dương', spec);
  const supabase = await createClient();
  const { error } = await supabase.schema('app').rpc('set_od_actual', { p_spec: spec, p_od: od, p_note: String(form.get('note') ?? '') });
  if (error) back(code, 'err', error.message, spec);
  revalidatePath(`/san-pham/${code}`);
  back(code, 'ok', od === null ? 'Đã bỏ OD thực tế' : 'Đã lưu OD thực tế: MES tra lại khuôn vỏ', spec);
}
