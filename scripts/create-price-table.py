"""Create the initial Excel price list from the original pricing snapshot."""
import json
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

root = Path(__file__).resolve().parent.parent
prices = json.loads((root / 'public/prices.json').read_text(encoding='utf-8'))
target = root / 'price-list.xlsx'
if target.exists():
    raise SystemExit('price-list.xlsx already exists; refusing to overwrite the editable list')

book = Workbook()
sheet = book.active
sheet.title = 'Прайс'
sheet.append(['Код','Название','Группа','Пн–Чт','Пт–Вс','Дек–янв Пн–Чт','Дек–янв Пт–Вс','Значение','Требует','Примечание'])

def row(code, name, group, rates=None, value=None, requires=None, note=None):
    sheet.append([code, name, group, *(rates or [None]*4), value, requires, note])

periods = [(prices['regular'],'weekday'),(prices['regular'],'weekend'),(prices['holiday'],'weekday'),(prices['holiday'],'weekend')]
def tier(p, day, count):
    return next(t for t in p[day] if t['maxGuests'] is None or count <= t['maxGuests'])

for code, name, count in [('rent_1_4','Аренда, до 4 гостей',4),('rent_5_8','Аренда, 5–8 гостей',8),('rent_9_10','Аренда, 9–10 гостей',10),('rent_11_plus','Аренда, от 11 гостей',11)]:
    row(code,name,'Аренда бани',[tier(p,d,count)['hourly'] for p,d in periods],note='₽ за час, без доплаты')
for code, name, count in [('surcharge_9_10','Доплата, 9–10 гостей',10),('surcharge_11_plus','Доплата, от 11 гостей',11)]:
    row(code,name,'Аренда бани',[tier(p,d,count).get('perGuest',0) for p,d in periods],note='₽ за каждого гостя сверх включённого количества за час')
row('min_hours','Минимальная аренда','Аренда бани',[p['minHours'] for p,d in periods],note='Часов; одинаковый минимум внутри каждого сезона')

for group in prices['groups']:
    for item in group['items']:
        row('service:'+item['id'],item['name'],group['title'],[item['price']]*4,requires=item.get('requires'),note='₽ за единицу')

package=prices['regular']['package']; morning=prices['holiday']['morning']; discounts=prices['discounts']
row('package_price',package['title'],'Акция',[package['price'],None,None,None],note='Фиксированная цена, только обычные Пн–Чт')
for code,name,value,note in [('package_hours','Длительность акции, часов',package['hours'],None),('package_guests','Максимум гостей по акции',package['maxGuests'],None),('package_included','Услуги, включённые в акцию',','.join(package['included']),'Коды услуг без service:, через запятую')]:
    row(code,name,'Акция',value=value,note=note)
for code,name,value in [('birthday_discount','Скидка имениннику, %',discounts['birthday']),('loyal_discount','Скидка постоянному клиенту, %',discounts['loyal']),('birthday_days','Дней до/после дня рождения',discounts['birthdayDays']),('morning_from','Утренний тариф: начало не ограничено (0)',morning['from']),('morning_until','Утренний тариф: до часа',morning['until']),('morning_discount','Утренний тариф: скидка, %',morning['discount']),('morning_birthday_extra','Утренний тариф: доп. скидка имениннику, п.п.',morning['birthdayExtra'])]:
    row(code,name,'Скидки',value=value)
for code,name,value in [('season_start_month','Месяц начала праздничного сезона',int(prices['holiday']['from'][5:7])),('season_start_day','День начала праздничного сезона',int(prices['holiday']['from'][8:])),('season_end_month','Месяц окончания праздничного сезона',int(prices['holiday']['through'][5:7])),('season_end_day','День окончания праздничного сезона',int(prices['holiday']['through'][8:]))]:
    row(code,name,'Праздничный сезон',value=value,note='Повторяется ежегодно; даты включительно')

sheet.freeze_panes='D2'; sheet.auto_filter.ref=sheet.dimensions
sheet.row_dimensions[1].height=33
for cell in sheet[1]:
    cell.fill=PatternFill('solid',fgColor='263B32');cell.font=Font(name='Calibri',color='FFFFFF',bold=True,size=11);cell.alignment=Alignment(vertical='center',wrap_text=True)
previous=None
for cells in sheet.iter_rows(min_row=2):
    group=cells[2].value
    first=group!=previous; previous=group
    for cell in cells:
        cell.font=Font(name='Calibri',size=11,color='25352E')
        cell.alignment=Alignment(vertical='center',wrap_text=cell.column in (2,3,10))
        if first: cell.border=Border(top=Side(style='thin',color='B6C9BF'))
        if 4<=cell.column<=8 and cell.value is not None:
            cell.fill=PatternFill('solid',fgColor='E8F2EA');cell.font=Font(name='Calibri',size=11,color='0C663B',bold=True)
            if isinstance(cell.value,(int,float)): cell.number_format='0.##'
    sheet.row_dimensions[cells[0].row].height=25
for i,width in enumerate([30,48,29,14,14,18,18,17,15,60],1): sheet.column_dimensions[get_column_letter(i)].width=width
sheet.sheet_view.showGridLines=False
book.save(target)
print(target)
