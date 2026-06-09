const PURPOSE_LABELS={wedding:'婚礼',opening:'开业',birthday:'生日'};
const STATUS_LABELS={pending:'待确认',making:'制作中',shipping:'配送中',done:'已完成'};
const PURPOSE_COLORS={wedding:'#e74c3c',opening:'#d4a017',birthday:'#e991c9'};
let currentMonth=new Date(),calOrders=[];

function switchTab(t){
  document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('active',['booking','admin','notifications'][i]===t));
  ['booking','admin','notifications'].forEach(id=>document.getElementById('tab-'+id).classList.toggle('hidden',id!==t));
  if(t==='admin'){renderCalendar();loadAnalytics();}
}
function showToast(msg,err){
  const el=document.getElementById('toast');el.textContent=msg;
  el.className='toast show'+(err?' error':'');
  setTimeout(()=>el.className='toast',2800);
}

// Booking
async function submitBooking(e){
  e.preventDefault();
  const f=e.target, data=Object.fromEntries(new FormData(f));
  data.budget_min=Number(data.budget_min)||0;
  data.budget_max=Number(data.budget_max)||0;
  try{
    const r=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const j=await r.json();
    if(r.ok){showToast(j.message||'预约成功！');f.reset();}else{showToast(j.error||'提交失败',true);}
  }catch(e){showToast('网络错误',true);}
}

// Calendar
function renderCalendar(){
  const y=currentMonth.getFullYear(), m=currentMonth.getMonth();
  document.getElementById('calTitle').textContent=y+'年'+(m+1)+'月';
  const first=new Date(y,m,1), last=new Date(y,m+1,0);
  const startDay=first.getDay()||7;
  const monthStr=(m<10?'0':'')+(m+1);
  fetch(`/api/orders?month=${y}-${monthStr}`).then(r=>r.json()).then(orders=>{
    calOrders=orders;
    const byDate={};
    orders.forEach(o=>{if(!byDate[o.book_date])byDate[o.book_date]=[];byDate[o.book_date].push(o);});
    const grid=document.getElementById('calGrid');
    grid.innerHTML=['周一','周二','周三','周四','周五','周六','周日'].map(d=>`<div class="weekday">${d}</div>`).join('');
    for(let i=1;i<startDay;i++) grid.innerHTML+='<div></div>';
    const today=new Date();today.setHours(0,0,0,0);
    for(let d=1;d<=last.getDate();d++){
      const dateStr=`${y}-${monthStr}-${d<10?'0':''}${d}`;
      const dt=new Date(y,m,d);
      const diff=Math.ceil((dt-today)/(86400000));
      const isToday=(dt.getTime()===today.getTime());
      const nearDeadline=diff>=0&&diff<=3;
      const list=byDate[dateStr]||[];
      const counts={wedding:0,opening:0,birthday:0};
      list.forEach(o=>counts[o.purpose]=(counts[o.purpose]||0)+1);
      const dots=['wedding','opening','birthday'].filter(p=>counts[p]>0).map(p=>`<span class="dot dot-${p}" title="${PURPOSE_LABELS[p]}:${counts[p]}"></span>`).join('');
      const classes=['cal-day'];if(isToday)classes.push('today');if(nearDeadline&&list.length)classes.push('near-deadline');
      grid.innerHTML+=`<div class="${classes.join(' ')}" onclick="showDayOrders('${dateStr}')"><div class="day-num">${d}</div><div class="count">${list.length?list.length+'单':''}</div><div class="dots">${dots}</div></div>`;
    }
  });
}
function changeMonth(dir){currentMonth.setMonth(currentMonth.getMonth()+dir);renderCalendar();}

// Day orders overlay
async function showDayOrders(dateStr){
  const r=await fetch(`/api/orders?start=${dateStr}&end=${dateStr}`);
  const orders=await r.json();
  const titleEl=document.getElementById('overlayTitle');
  titleEl.textContent=dateStr+' 共 '+orders.length+' 笔订单';
  const container=document.getElementById('overlayOrders');
  if(!orders.length){container.innerHTML='<p style="color:#999;text-align:center;padding:20px">当日暂无预约</p>';}
  else{container.innerHTML=orders.map(o=>renderOrderCard(o)).join('');}
  document.getElementById('dayOverlay').classList.remove('hidden');
}
function closeDayDetail(){document.getElementById('dayOverlay').classList.add('hidden');}

let editingOrderId=null;
function renderOrderCard(o){
  const nearDate=new Date(o.book_date);const today=new Date();today.setHours(0,0,0,0);
  const diff=Math.ceil((nearDate-today)/(86400000));
  const urgency=diff>=0&&diff<=3?'color:var(--wedding);font-weight:700':'';
  const isEditing=editingOrderId===o.id;
  if(isEditing){
    return `<div class="order-card ${o.purpose}" id="order-card-${o.id}">
      <div class="order-meta">
        <span class="name">编辑订单 #${o.id}</span>
        <span class="badge badge-${o.status}">${STATUS_LABELS[o.status]}</span>
      </div>
      <div class="edit-form">
        <div class="form-row">
          <div class="form-group"><label>姓名 *</label><input type="text" id="edit-name-${o.id}" value="${o.customer_name}" required></div>
          <div class="form-group"><label>手机号 *</label><input type="tel" id="edit-phone-${o.id}" value="${o.phone}" required></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>预约日期 *</label><input type="date" id="edit-date-${o.id}" value="${o.book_date}" required></div>
          <div class="form-group"><label>用途 *</label>
            <select id="edit-purpose-${o.id}" required>
              <option value="wedding" ${o.purpose==='wedding'?'selected':''}>婚礼</option>
              <option value="opening" ${o.purpose==='opening'?'selected':''}>开业</option>
              <option value="birthday" ${o.purpose==='birthday'?'selected':''}>生日</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>预算下限 (元)</label><input type="number" id="edit-bmin-${o.id}" min="0" value="${o.budget_min}"></div>
          <div class="form-group"><label>预算上限 (元)</label><input type="number" id="edit-bmax-${o.id}" min="0" value="${o.budget_max}"></div>
        </div>
        <div class="form-group"><label>特殊要求</label><textarea id="edit-req-${o.id}" rows="2">${o.requirements||''}</textarea></div>
      </div>
      <div class="timestamps">
        <span>创建时间: ${o.created_at}</span>
        ${o.confirmed_at?`<span>确认时间: ${o.confirmed_at}</span>`:''}
      </div>
      <div class="order-actions">
        <button class="btn-confirm" onclick="saveOrderEdit(${o.id})">保存</button>
        <button class="btn-reject" onclick="cancelOrderEdit()">取消</button>
      </div>
    </div>`;
  }
  return `<div class="order-card ${o.purpose}" id="order-card-${o.id}">
    <div class="order-meta">
      <span class="name">${o.customer_name}</span>
      <span class="badge badge-${o.purpose}">${PURPOSE_LABELS[o.purpose]}</span>
      <span class="badge badge-${o.status}">${STATUS_LABELS[o.status]}</span>
      <span style="${urgency}">${o.book_date}</span>
      <span>${o.phone}</span>
    </div>
    <div style="font-size:13px;color:#666">预算: ¥${o.budget_min}-¥${o.budget_max} | 要求: ${o.requirements||'无'}</div>
    <div class="timestamps">
      <span>创建: ${o.created_at}</span>
      ${o.confirmed_at?`<span>确认: ${o.confirmed_at}</span>`:''}
    </div>
    <div class="order-actions">
      ${o.status==='pending'?`<button class="btn-confirm" onclick="confirmOrder(${o.id})">确认接单</button><button class="btn-reject" onclick="rejectOrder(${o.id})">拒绝</button>`:''}
      ${o.status==='making'?`<button class="btn-shipping" onclick="updateStatus(${o.id},'shipping')">开始配送</button>`:''}
      ${o.status==='shipping'?`<button class="btn-done-btn" onclick="updateStatus(${o.id},'done')">完成</button>`:''}
      ${o.status!=='pending'?`<button class="btn-edit" onclick="startEditOrder(${o.id})">编辑</button>`:''}
    </div>
  </div>`;
}

async function confirmOrder(id){
  const r=await fetch(`/api/orders/${id}/confirm`,{method:'POST'});
  const j=await r.json();showToast(j.message);refreshCurrentDay();
}
async function rejectOrder(id){
  if(!confirm('确定拒绝此订单？'))return;
  const r=await fetch(`/api/orders/${id}/reject`,{method:'POST'});
  const j=await r.json();showToast(j.message);refreshCurrentDay();
}
async function updateStatus(id,status){
  const r=await fetch(`/api/orders/${id}/status`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});
  const j=await r.json();showToast(j.message);refreshCurrentDay();
}
function refreshCurrentDay(){
  const title=document.getElementById('overlayTitle');
  const match=title.textContent.match(/(\d{4}-\d{2}-\d{2})/);
  if(match)showDayOrders(match[1]);
  renderCalendar();
}
function startEditOrder(id){
  editingOrderId=id;
  const title=document.getElementById('overlayTitle');
  const match=title.textContent.match(/(\d{4}-\d{2}-\d{2})/);
  if(match)showDayOrders(match[1]);
}
function cancelOrderEdit(){
  editingOrderId=null;
  const title=document.getElementById('overlayTitle');
  const match=title.textContent.match(/(\d{4}-\d{2}-\d{2})/);
  if(match)showDayOrders(match[1]);
}
async function saveOrderEdit(id){
  const data={
    customer_name:document.getElementById('edit-name-'+id).value.trim(),
    phone:document.getElementById('edit-phone-'+id).value.trim(),
    book_date:document.getElementById('edit-date-'+id).value,
    purpose:document.getElementById('edit-purpose-'+id).value,
    budget_min:Number(document.getElementById('edit-bmin-'+id).value)||0,
    budget_max:Number(document.getElementById('edit-bmax-'+id).value)||0,
    requirements:document.getElementById('edit-req-'+id).value.trim()
  };
  if(!data.customer_name||!data.phone||!data.book_date||!data.purpose){
    showToast('请填写必填项',true);return;
  }
  try{
    const r=await fetch(`/api/orders/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const j=await r.json();
    if(r.ok){
      let msg=j.message||'修改成功！';
      if(j.date_changed){
        msg=`订单已成功修改，已从 ${j.old_date} 移至 ${j.new_date}`;
      }
      showToast(msg);
      editingOrderId=null;
      refreshCurrentDay();
    }else{
      showToast(j.error||'修改失败',true);
    }
  }catch(e){showToast('网络错误',true);}
}

// Analytics
async function loadAnalytics(){
  const r=await fetch('/api/analytics/next-week');
  const days=await r.json();
  const max=Math.max(...days.map(d=>d.total),1);
  const bar=document.getElementById('analyticsBar');
  bar.innerHTML=days.map(d=>{
    const h=Math.max(4, d.total/max*120);
    const parts=['wedding','opening','birthday'].filter(p=>d.by_purpose.find(x=>x.purpose===p));
    const segs=parts.map(p=>{
      const c=d.by_purpose.find(x=>x.purpose===p);
      const sh=Math.max(2,c.count/max*120);
      return `<div class="bar" style="height:${sh}px;background:${PURPOSE_COLORS[p]}" title="${PURPOSE_LABELS[p]}:${c.count}"></div>`;
    }).join('');
    return `<div class="analytics-col">${d.total?segs:`<div class="bar" style="height:4px;background:#eee"></div>`}<div class="val">${d.total}</div><div class="label">${d.weekday}<br>${d.date.slice(5)}</div></div>`;
  }).join('');
}

// Notifications
async function checkNotifications(){
  const phone=document.getElementById('notifPhone').value.trim();
  if(!phone){showToast('请输入手机号',true);return;}
  const r=await fetch(`/api/notifications/${phone}`);
  const list=await r.json();
  const el=document.getElementById('notifList');
  if(!list.length){el.innerHTML='<p style="color:#999;text-align:center;padding:16px">暂无通知</p>';}
  else{el.innerHTML=list.map(n=>`<div class="notif-item"><span class="notif-date">${n.book_date}</span> ${PURPOSE_LABELS[n.purpose]}花束 — 状态已更新为 <strong>${STATUS_LABELS[n.status]}</strong></div>`).join('');}
}

// Init
document.querySelector('input[name="book_date"]').min=new Date().toISOString().slice(0,10);
