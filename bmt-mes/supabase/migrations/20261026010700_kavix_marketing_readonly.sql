-- Anh Bình 07/12/2026 ("A11 cho phép đọc từ MES"): AI Kỹ thuật KAVIX (hệ thống KAVIX Marketing Center) đọc dữ liệu sản phẩm
-- KAVIX từ MES, CHỈ ĐỌC, mỗi ngày một lần.
--   * 2 view trong integ: sản phẩm KAVIX (spec hiện hành + kết quả tính) và danh mục vật liệu đang dùng.
--     Không có giá, giá vốn, nhà cung cấp, khách hàng, đơn hàng, tồn kho, người dùng.
--   * security_invoker = false có chủ đích: người đọc là role kỹ thuật kavix_reader, không phải người dùng MES (không có
--     core.has_perm). Thu quyền anon/authenticated; chỉ kavix_reader được SELECT.
--   * Role kavix_reader: đăng nhập được, mặc định giao dịch chỉ đọc, tối đa 3 kết nối, hết giờ 20 giây.
--     Mật khẩu đặt riêng (không ghi trong migration).
--   * Anh Bình 07/12/2026 "Toàn bộ dòng F120 của KAVIX vỏ màu 2004": quy tắc màu đã có (brand_sheath_colors KAVIX/LSZH/F120-
--     = RAL 2004, migration 10000). Chỉ sửa câu mô tả spec mua của LSZH-O/LSZH-G đang ghi "dùng cho HEIZKA"/"dùng cho KAVIX"
--     gây hiểu sai (AI Kỹ thuật đã báo lệch màu vì câu này).

-- 1. View chỉ đọc
create or replace view integ.v_kavix_mes_export with (security_invoker = false) as
select p.code, p.group_code, g.name as group_name, p.sales_name, p.description,
       coalesce(s.brand, p.default_brand) as brand, s.version as spec_version, s.status as spec_status, s.released_at,
       jsonb_build_object('cores', s.cores, 'pairs', s.pairs, 'core_code', s.core_code, 'insulation', s.insulation, 'sheath', s.sheath,
         'ins_thickness_mm', s.ins_thickness_mm, 'sheath_thickness_mm', s.sheath_thickness_mm, 'shield', s.shield, 'pet_tape', s.pet_tape,
         'alpet_width_mm', s.alpet_width_mm, 'conductor_mat', s.conductor_mat, 'wire_dia_mm', s.wire_dia_mm, 'wire_count', s.wire_count,
         'wire_mix', s.wire_mix, 'drain_mat', s.drain_mat, 'drain_dia_mm', s.drain_dia_mm, 'drain_wires', s.drain_wires,
         'sheath_color', s.sheath_color, 'insulation_colors', s.insulation_colors, 'core_colors', s.core_colors,
         'pack_type', s.pack_type, 'm_per_pack', s.m_per_pack, 'source_basis', s.source_basis) as spec,
       jsonb_build_object('a_total_mm2', r.a_total_mm2, 'od_mm', r.od_mm, 'od_actual_mm', r.od_actual_mm, 'rdc_calc', r.rdc_calc,
         'rdc_limit', r.rdc_limit, 'total_kgkm', r.total_kgkm, 'tech_check', r.tech_check) as results
  from master.products p
  join master.product_specs s on s.id = p.current_spec_id
  left join master.spec_results r on r.spec_id = s.id
  left join master.product_groups g on g.code = p.group_code
 where p.active and coalesce(s.brand, p.default_brand) = 'KAVIX';
comment on view integ.v_kavix_mes_export is 'Chỉ đọc cho KAVIX Marketing (AI Kỹ thuật A11): sản phẩm KAVIX, spec hiện hành, kết quả tính. Không giá/khách/đơn.';

create or replace view integ.v_kavix_mes_materials with (security_invoker = false) as
select code, name, group_code, purchase_spec, uom, density, data_note from master.materials where active;
comment on view integ.v_kavix_mes_materials is 'Chỉ đọc cho KAVIX Marketing: danh mục vật liệu đang dùng (không giá, không nhà cung cấp).';

revoke all on integ.v_kavix_mes_export, integ.v_kavix_mes_materials from public, anon, authenticated;

-- 2. Role chỉ đọc
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'kavix_reader') then
    create role kavix_reader login noinherit connection limit 3;
  end if;
end $$;
alter role kavix_reader set default_transaction_read_only = on;
alter role kavix_reader set statement_timeout = '20s';
alter role kavix_reader set idle_in_transaction_session_timeout = '30s';
grant usage on schema integ to kavix_reader;
grant select on integ.v_kavix_mes_export, integ.v_kavix_mes_materials to kavix_reader;

-- 3. Câu mô tả spec mua của hạt vỏ LSZH (không đổi mã, màu, BOM)
update master.materials
   set purchase_spec = 'Compound vỏ LSZH pha màu sẵn RAL 2004 (cam) – dùng cho mọi cáp HEIZKA và cáp KAVIX F120 / chống cháy chống nhiễu'
 where code = 'LSZH-O';
update master.materials
   set purchase_spec = 'Compound vỏ LSZH pha màu sẵn RAL 6037 (xanh) – dùng cho dây dân dụng KAVIX HOMESAFE và cáp KAVIX không chống nhiễu (trừ dòng F120)'
 where code = 'LSZH-G';
