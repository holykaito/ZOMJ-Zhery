// Sách hướng dẫn: reference page reachable from the main menu (battlefield, damage, targets, crowd control, roles).
import { ROLES } from '../cards/Roles';
import { roleImg } from './roleIcons';

const sec = (title: string, rows: [string, string][]) =>
  `<section class="gd-sec"><h3>${title}</h3><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`;

export function guideHtml(header: string): string {
  return `<div class="screen">${header}<div class="scroll pad guide">
    <section class="gd-sec"><h3>Trận hướng dẫn</h3><p>Chơi một trận tập có người chỉ từng bước: cách thả thẻ, quỷ hỏa, đánh Đền. Không có phần thưởng.</p><button class="btn primary" data-action="tut-replay"><span>Chơi trận hướng dẫn</span></button></section>
    ${sec('Chiến trường', [
      ['Mục tiêu', 'Phá Đền chính của đối thủ để thắng ngay. Hết giờ thì bên phá được nhiều đền hơn sẽ thắng; hòa thì vào hiệp phụ, bên phá đền trước thắng.'],
      ['Đền', 'Mỗi bên có 2 Đền phòng thủ và 1 Đền chính. Đền tự bắn kẻ địch đến gần. Đền chính chỉ bắt đầu bắn khi bị tấn công hoặc khi một đền phòng thủ của phe đó sụp.'],
      ['Sông và cầu', 'Giữa sân là sông. Đơn vị mặt đất phải đi qua 2 cây cầu. Đơn vị bay và đơn vị bơi qua sông tự do. Đơn vị bơi đứng dưới sông được thêm tầm đánh và sát thương.'],
      ['Rừng', 'Hai dải rừng ở hai bờ sông. Thức thần mặt đất đứng trong rừng chỉ bị nhắm từ cự ly gần (3 ô), trừ khi kẻ đánh cũng ở trong rừng hoặc nhìn xuyên được rừng như Hắc Báo.'],
      ['Quỷ hỏa', 'Năng lượng để thả thẻ, hồi dần theo thời gian và nhanh gấp đôi trong phút cuối và hiệp phụ.'],
      ['Vùng thả thẻ', 'Thức thần, Đại linh và phép thả được ở nửa sân của bạn (phép thả được ở bất kỳ đâu trên sân).'],
    ])}
    ${sec('Loại thẻ', [
      ['Thức thần', 'Tự đi theo đường và tấn công. Có nhiều vai trò khác nhau.'],
      ['Đại linh', 'Đứng yên một chỗ, bắn hoặc hỗ trợ cho tới khi hết thời gian tồn tại hoặc bị phá.'],
      ['Phép thuật', 'Tác dụng ngay lên vùng bạn chọn: gây sát thương, hỗ trợ hoặc khống chế.'],
    ])}
    <section class="gd-sec"><h3>Vai trò</h3><ul class="tut-roles">${ROLES.map((r) => `<li><span class="rico">${roleImg(r.id)}</span><div><b>${r.label}</b> ${r.desc}</div></li>`).join('')}</ul></section>
    ${sec('Các loại sát thương', [
      ['Đòn đánh thường', 'Sát thương cơ bản của mỗi thức thần, đại linh và đền, tăng theo cấp thẻ.'],
      ['Đạn, tên, bom (vật thể)', 'Đòn bắn bay tới mục tiêu. Một số thẻ chống đạn, như Tản Yêu giảm 80% sát thương loại này từ thức thần và đại linh.'],
      ['Sát thương vùng', 'Một đòn hoặc vụ nổ trúng nhiều kẻ địch cùng lúc, thường nhỏ dần ở rìa.'],
      ['Sát thương cố định', 'Con số ghi sẵn trong kỹ năng (nổ khi chết, sóng nước, mưa tên...). Tăng theo cấp thẻ, mô tả thẻ tự cập nhật theo cấp.'],
      ['Sát thương theo % máu', 'Tính theo máu tối đa của mục tiêu (Châm Nữ, Trậm), hiệu quả với mục tiêu nhiều máu.'],
      ['Sát thương liên tục', 'Bỏng và Độc gây sát thương đều đặn trong một khoảng thời gian.'],
      ['Sát thương phép', 'Từ thẻ phép và kỹ năng đặc biệt. Đền thường nhận ít hơn, mỗi phép ghi riêng.'],
      ['Công phá', 'Một số thẻ gây sát thương cao gấp nhiều lần lên Đền và Đại linh.'],
    ])}
    ${sec('Loại mục tiêu', [
      ['Thức thần, Đại linh, Đền', 'Mỗi thẻ ghi rõ nó đánh được loại nào. Có thẻ chỉ đánh Đền và Đại linh.'],
      ['Mặt đất / Trên không', 'Thẻ chỉ đánh mặt đất không với tới được đơn vị bay. Thẻ ghi "Tất cả" đánh được cả hai.'],
    ])}
    ${sec('Hiệu ứng khống chế', [
      ['Choáng', 'Đứng yên, không đánh, không dùng kỹ năng.'],
      ['Ngủ', 'Như choáng, nhưng tỉnh ngay khi bị trúng đòn.'],
      ['Trói', 'Không thể di chuyển nhưng vẫn đánh được kẻ trong tầm.'],
      ['Làm chậm', 'Giảm tốc chạy; một số thẻ còn giảm cả tốc đánh.'],
      ['Biến hình', 'Hóa thành thỏ hoặc quả thông: vẫn di chuyển nhưng không đánh và không dùng kỹ năng.'],
      ['Hỗn loạn', 'Mất phương hướng, có thể đánh nhầm cả đồng đội.'],
      ['Khóa nội tại', 'Kỹ năng bị động ngừng hoạt động.'],
      ['Đẩy lùi', 'Bị đẩy ra xa vài ô.'],
      ['Miễn khống chế', 'Vài thẻ chặn được khống chế, như gió hộ thân của Đại Thiên Cẩu (chặn một lần choáng, ngủ, trói, biến hình hoặc hỗn loạn). Đền không bị khống chế.'],
    ])}
    ${sec('Trạng thái khác', [
      ['Độc', 'Mất máu đều đặn theo thời gian; hiệu ứng độc từ Trậm và vài thẻ khác.'],
      ['Bỏng', 'Chịu sát thương lửa mỗi nhịp trong vài giây; sát thương tăng theo cấp thẻ gây bỏng.'],
      ['Giảm / cấm hồi máu', 'Lượng máu được hồi bị giảm hoặc chặn hoàn toàn.'],
      ['Yếu đi / Chịu thêm sát thương', 'Đòn đánh yếu hơn, hoặc nhận thêm sát thương từ mọi nguồn.'],
      ['Tăng công / tốc đánh / tốc chạy / thủ', 'Hiệu ứng tăng cường từ phép và kỹ năng, mất khi hết thời gian. Phép tăng cường và khống chế kéo dài thêm khi thẻ lên cấp.'],
      ['Khiên', 'Hấp thụ một lượng sát thương trước khi tới máu, tự mất sau một thời gian.'],
      ['Xem hiệu ứng trong trận', 'Chạm vào một đơn vị trên sân để xem các hiệu ứng đang chịu và thời gian còn lại.'],
    ])}
    ${sec('Gợi ý chiến thuật cho bộ bài chuẩn', [
      ['Cân bằng 10 thẻ', 'Khoảng 5 thức thần, 3 đại linh và 2 phép. Có ít nhất một thẻ đỡ đòn, một thẻ đánh từ xa, một thẻ đánh vùng và một thẻ đánh được trên không.'],
      ['Quỷ hỏa trung bình', 'Giữ trong khoảng 3.5 đến 4.2. Thấp hơn thì ra thẻ liên tục, cao hơn thì phải tích trữ quỷ hỏa.'],
      ['Mở đầu', 'Đặt một thẻ rẻ ở sát đền để dò đối thủ, chưa nên tung thẻ đắt. Giữ phép cho thời điểm đối thủ dồn nhiều đơn vị.'],
      ['Công và thủ', 'Đặt thẻ đỡ đòn phía trước, thẻ đánh xa phía sau. Đại linh đặt gần đường giao tranh để vừa chặn vừa hỗ trợ.'],
      ['Phản công', 'Đổi quỷ hỏa có lợi: dùng thẻ rẻ khắc chế thẻ đắt của đối thủ, rồi cho các đơn vị còn sống đẩy tiếp sang bên kia.'],
      ['Khống chế và hỗ trợ', 'Dùng khống chế để ngắt đòn công phá hoặc kẻ đánh mạnh, dùng khiên và hồi máu cho đơn vị đã đi được xa.'],
      ['Nâng cấp', 'Ưu tiên nâng cấp các thẻ bạn dùng nhiều nhất; thẻ lên cấp mạnh hơn cả về chỉ số lẫn thời gian hiệu lực của phép.'],
    ])}
  </div></div>`;
}
