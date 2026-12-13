-- Phát hành spec 3 mã KAVIX mới: CTRL-KVAWG22S2PC, HOME-KV40X2LZ, HOME-KV60X2LZ (anh Bình yêu cầu 13/12/2026).
-- Ba điểm đang chặn phát hành (master.check_spec) và quyết định của anh Bình:
--  1. AWG22 chưa có giới hạn Rdc (IEC TR 62602 chỉ từ AWG20): lấy 55,4 Ω/km đồng trần, 59,4 Ω/km mạ thiếc
--     (số tham khảo Cableizer / UL ~55 Ω/km, 20 °C). Ruột 11 × 0,20 TC tính 52,67 Ω/km → đạt.
--  2. "Xác nhận quy trình bện nhiều cấp" (ruột > 50 sợi) trước đây không có cách xác nhận: thêm cột
--     master.product_specs.multi_bunch_note (giống chấp nhận sai lệch Rdc); có nội dung thì check_spec không chặn.
--     Ghi xác nhận cho HOME-KV40X2LZ (80 sợi), HOME-KV60X2LZ (120 sợi): cùng ruột với bản vỏ FR-PVC đã phát hành.
--  3. HOME-KV60X2LZ 201 kg/km × 500 m = 100,7 kg > 100 kg/kiện: đổi sang bobin gỗ 305 m (~61 kg/kiện).
-- Sau đó phát hành bằng app.admin_spec_release nhân danh Quản trị (DB dựng mới không có Quản trị thì để Nháp).

-- 1. Giới hạn Rdc AWG22
update master.core_types
   set rdc_limit = 55.4, rdc_limit_tc = 59.4,
       rdc_source = 'Tham khảo Cableizer / UL (IEC TR 62602 không có AWG22), lõi bện, đồng trần / mạ thiếc, 20 °C'
 where code = 'A22';

-- 2. Xác nhận bện nhiều cấp
alter table master.product_specs add column if not exists multi_bunch_note text;
comment on column master.product_specs.multi_bunch_note is
  'Xác nhận quy trình bện nhiều cấp (ruột > 50 sợi): có nội dung thì check_spec không chặn phát hành';

do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('master.check_spec(uuid)'::regprocedure);
  v_new := replace(v_def, 'if s.wire_count > 50 then',
                          'if s.wire_count > 50 and coalesce(s.multi_bunch_note, '''') = '''' then');
  if v_new = v_def then raise exception 'master.check_spec: không thấy đoạn kiểm bện nhiều cấp'; end if;
  execute v_new;
end $$;

-- 3 + phát hành
do $$
declare v_admin uuid; x record;
begin
  -- Tính lại giới hạn Rdc của mã AWG22
  for x in select s.id from master.product_specs s join master.products p on p.id = s.product_id
            where s.core_code = 'A22' and s.status not in ('RELEASED', 'OBSOLETE') loop
    perform master.calc_spec(x.id);
  end loop;

  update master.product_specs s
     set multi_bunch_note = 'Quản trị xác nhận 13/12/2026: bện nhiều cấp như bản vỏ FR-PVC cùng ruột ('
                            || replace(p.code, 'X2LZ', 'X2FP') || ') đã phát hành'
    from master.products p
   where p.current_spec_id = s.id and p.code in ('HOME-KV40X2LZ', 'HOME-KV60X2LZ')
     and s.status not in ('RELEASED', 'OBSOLETE') and coalesce(s.multi_bunch_note, '') = '';

  update master.product_specs s set m_per_pack = 305
    from master.products p
   where p.current_spec_id = s.id and p.code = 'HOME-KV60X2LZ'
     and s.status not in ('RELEASED', 'OBSOLETE') and s.pack_type = 'Bobin gỗ' and s.m_per_pack = 500;

  select ur.user_id into v_admin from core.user_roles ur join core.profiles p on p.id = ur.user_id
   where ur.role_code = 'ADMIN' and p.status = 'ACTIVE' order by p.created_at limit 1;
  if v_admin is null then return; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  for x in select s.id from master.product_specs s join master.products p on p.current_spec_id = s.id
            where p.code in ('CTRL-KVAWG22S2PC', 'HOME-KV40X2LZ', 'HOME-KV60X2LZ')
              and s.status not in ('RELEASED', 'OBSOLETE') order by p.code loop
    perform app.admin_spec_release(x.id, 'Quản trị phát hành theo yêu cầu 13/12/2026');
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
