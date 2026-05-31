// =========================================================================
// APPLICATIONS MOBILE: QUẢN LÝ LỊCH TRÌNH VÀ NHẬT TRÌNH LIVE VỆ TINH TÀI XẾ (PHẦN 1)
// File: src/components/LichTrinhTab.js
// =========================================================================
import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet, Text, View, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, Modal, TextInput, SafeAreaView
} from 'react-native';
import { createClient } from '@supabase/supabase-js';
import 'react-native-url-polyfill/auto'; // Khởi chạy polyfill bẻ gãy lỗi WebSocket mạng Android/iOS

// 🌟 TRÍCH XUẤT TỰ ĐỘNG TỪ FILE .ENV CỦA ỨNG DỤNG EXPO TRÚC QUỲNH LOGISTICS
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// Khởi tạo thực thể lắng nghe Realtime hợp lệ
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Trích xuất instance kết nối API Axios 
const axiosMobileRaw = require('../api/axiosMobile');
const axiosMobile = axiosMobileRaw.default || axiosMobileRaw;

export default function LichTrinhTab({ driverInfo }) {
  // --- Hệ thống State đồng bộ dữ liệu ERP ---
  const [currentTrip, setCurrentTrip] = useState(null);
  const [tripHistory, setTripHistory] = useState([]);
  const [orders, setOrders] = useState([]); // MẢNG PHẲNG LƯU TRỮ THÔNG TIN ĐƠN HÀNG VÀ CƯỚC PHÍ LIVE
  const [dsBaoCaoChuyen, setDsBaoCaoChuyen] = useState([]);
  const [fetchingTrip, setFetchingTrip] = useState(false);

  // --- CẤU HÌNH BIẾN FORM BÁO CÁO LIVE DỌC ĐƯỜNG TRƯỜNG BẮC - NAM ---
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loaiBaoCao, setLoaiBaoCao] = useState('do_dau'); // do_dau | len_hang | xuong_hang | phi_phat_sinh
  const [viTri, setViTri] = useState('');
  const [soLitDau, setSoLitDau] = useState('');
  const [soTien, setSoTien] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadingGpsNgam, setLoadingGpsNgam] = useState(false); // Đèn trạng thái quét tọa độ tự động

  // --- CẤU HÌNH BIẾN FORM SỬA NHANH BÁO CÁO PHÁT SINH SAI SÓT PHẲNG ---
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedBaoCaoId, setSelectedBaoCaoId] = useState(null);
  const [editSoLitDau, setEditSoLitDau] = useState('');
  const [editSoTien, setEditSoTien] = useState('');
  const [editGhiChu, setEditGhiChu] = useState('');
  const [editDanhSachAnh, setEditDanhSachAnh] = useState([]); // Mảng lưu trữ tạm thời mảng ảnh khi sửa đơn
  const [updatingBaoCao, setUpdatingBaoCao] = useState(false);

  // --- ĐỒNG BỘ ĐA BIẾN: Tách biệt hoàn toàn mảng ảnh cho 4 phân hệ độc lập ---
  const [danhSachAnhTheoLoai, setDanhSachAnhTheoLoai] = useState({
    do_dau: [], len_hang: [], xuong_hang: [], phi_phat_sinh: []
  });

  const mangAnhHienHanh = danhSachAnhTheoLoai[loaiBaoCao] || [];
  // --- 1. Hàm nạp danh sách cước hàng hóa phẳng từ Supabase Client (Đã nhúng Regex bảo mật ẩn cước) ---
  const fetchHangHoaVaCuocTrongChuyen = async (idLichTrinh) => {
    if (!idLichTrinh) {
      setOrders([]);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('hang_hoa_va_cuoc')
        .select('*')
        .eq('id_lich_trinh', idLichTrinh);
      if (!error && data) {
        // BẢO MẬT: Quét mảng thô từ Supabase và cắt bỏ đoạn "- Cước: ...đ" trước khi cập nhật State tài xế
        const secureOrders = data.map(order => {
          const textGoc = order.chi_tiet_hang_hoa_va_cuoc || '';
          const textAnCuoc = textGoc.replace(/-\s*Cước\s*:\s*[\d.,\s]+(đ|VND|vnd)?/gi, '').trim();
          return {
            ...order,
            chi_tiet_hang_hoa_va_cuoc: textAnCuoc || 'Chưa có thông tin hàng hóa'
          };
        });
        setOrders(secureOrders);
      } else if (error) {
        console.log("Lỗi tải danh sách cước phẳng:", error.message);
      }
    } catch (err) {
      console.log("Lỗi ngoại lệ tải cước phẳng:", err.message);
    }
  };

  // --- 2. Hàm nạp danh sách báo cáo live chặng đi từ Backend ---
  const fetchBaoCaoTrongChuyen = (idLichTrinh) => {
    if (!idLichTrinh) return;
    axiosMobile.get(`chuyen/bao-cao-live?id_lich_trinh=${idLichTrinh}`)
      .then((res) => {
        if (res.data && res.data.success) {
          setDsBaoCaoChuyen(res.data.data || []);
        }
      })
      .catch((err) => {
        console.log("Lỗi tải danh sách báo cáo chặng đi:", err.message);
      });
  };

  // --- 3. Thuật toán quét dữ liệu live lấy lệnh điều động ca chạy nền ---
  const fetchCurrentTrip = () => {
    setFetchingTrip(true);
    axiosMobile.get('chuyen').then((response) => {
      let mangChuyenXe = [];
      const resData = response.data;
      if (resData && resData.success && Array.isArray(resData.data)) { mangChuyenXe = resData.data; }
      else if (Array.isArray(resData)) { mangChuyenXe = resData; }

      const maNhanSuAuth = driverInfo && driverInfo.ma_nhan_su ? String(driverInfo.ma_nhan_su).toUpperCase().trim() : '';
      const uuidAuth = driverInfo && driverInfo.id ? String(driverInfo.id).toLowerCase().trim() : '';

      const activeTrip = mangChuyenXe.find((trip) => {
        // 🌟 BẢN VÁ PHÒNG VỆ: Kiểm tra cả trường băm UUID thô lẫn thuộc tính Object lồng từ câu lệnh JOIN SQL
        const laiChinhId = trip.id_lai_chinh && typeof trip.id_lai_chinh === 'string' ? trip.id_lai_chinh : (trip.lai_chinh?.id || '');
        const laiPhuId = trip.id_lai_phu && typeof trip.id_lai_phu === 'string' ? trip.id_lai_phu : (trip.lai_phu?.id || '');
        
        const maXeVietChinh = trip.lai_chinh?.ma_nhan_su ? String(trip.lai_chinh.ma_nhan_su).toUpperCase().trim() : '';
        const maXeVietPhu = trip.lai_phu?.ma_nhan_su ? String(trip.lai_phu.ma_nhan_su).toUpperCase().trim() : '';

        const laTaiXeChinh = laiChinhId.toLowerCase().includes(uuidAuth) || maXeVietChinh.includes(maNhanSuAuth);
        const laTaiXePhu = laiPhuId.toLowerCase().includes(uuidAuth) || maXeVietPhu.includes(maNhanSuAuth);
        
        const trangThaiChuyenLive = trip.trang_thai_chuyen ? String(trip.trang_thai_chuyen).toLowerCase().trim() : '';
        
        // 🌟 CHỐT KHÓA ĐỒNG BỘ: Bọc cứng trạng thái 'chieu_ve' để giữ currentTrip không bị Null khi Web nhảy sang chặng về
        const dangChay = [
          'cho_chay', 
          'chieu_di', 
          'dang_quay_dau', 
          'đang quay đầu', 
          'chieu_ve'
        ].includes(trangThaiChuyenLive);

        return (laTaiXeChinh || laTaiXePhu) && dangChay;
      });

      setCurrentTrip(activeTrip || null);
      
      if (activeTrip && activeTrip.id) {
        fetchBaoCaoTrongChuyen(activeTrip.id);
        fetchHangHoaVaCuocTrongChuyen(activeTrip.id); 
      } else {
        setDsBaoCaoChuyen([]);
        setOrders([]);
      }

      // --- 🌟 VÁ LỖI MẢNG LỊCH SỬ CHUYẾN ĐI TƯƠNG TỰ ---
      const tripHistoryFiltered = mangChuyenXe.filter((trip) => {
        const laiChinhId = trip.id_lai_chinh && typeof trip.id_lai_chinh === 'string' ? trip.id_lai_chinh : (trip.lai_chinh?.id || '');
        const laiPhuId = trip.id_lai_phu && typeof trip.id_lai_phu === 'string' ? trip.id_lai_phu : (trip.lai_phu?.id || '');
        const maXeVietChinh = trip.lai_chinh?.ma_nhan_su ? String(trip.lai_chinh.ma_nhan_su).toUpperCase().trim() : '';
        const maXeVietPhu = trip.lai_phu?.ma_nhan_su ? String(trip.lai_phu.ma_nhan_su).toUpperCase().trim() : '';

        const laCuaDriver = laiChinhId.toLowerCase().includes(uuidAuth) || maXeVietChinh.includes(maNhanSuAuth) ||
                            laiPhuId.toLowerCase().includes(uuidAuth) || maXeVietPhu.includes(maNhanSuAuth);
        
        const trangThaiChuyenLive = trip.trang_thai_chuyen ? String(trip.trang_thai_chuyen).toLowerCase().trim() : '';
        return laCuaDriver && ['hoan_thanh', 'hoanthanh'].includes(trangThaiChuyenLive);
      });
      
      setTripHistory(tripHistoryFiltered.sort((a, b) => b.id - a.id));
      setFetchingTrip(false);

    }).catch((error) => {
      console.error("Lỗi quét chuyến xe tại Mobile:", error);
      setFetchingTrip(false);
    });  
  };

  // --- 4. Luồng đồng bộ Realtime đa kênh toàn diện từ Web Văn phòng ---
  useEffect(() => {
    // Tải dữ liệu live lần đầu khi vào tab
    fetchCurrentTrip();

    if (!driverInfo || !driverInfo.id) return;

    // Kích hoạt cổng kết nối Realtime đa kênh lắng nghe biến động hệ thống
    const bieuDoRealtimeApp = supabase
      .channel('app-tai-xe-realtime')
      
      // Lắng nghe biến động bảng chuyến xe (Bao gồm Đổi chặng, Kết thúc chuyến, Thêm mới)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lich_trinh_chuyen' }, (payload) => {
        console.log("⚡ [Realtime] Phát hiện thay đổi thông tin lộ trình từ Web");
        fetchCurrentTrip();
      })

      // Lắng nghe biến động bảng hàng hóa (Web sửa thông tin đơn hàng, sửa khẩn cấp)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hang_hoa_va_cuoc' }, (payload) => {
        console.log("⚡ [Realtime] Phát hiện thay đổi bảng hàng hóa & cước phí");
        fetchCurrentTrip(); 
      })
      .subscribe();

    // 🌟 [REALTIME BỔ SUNG]: Đăng ký kênh Broadcast riêng biệt theo UUID tài xế để bắt lệnh điều hành trực tiếp
    const kenhThongBaoCongViec = supabase
      .channel(`tai_xe_${driverInfo.id}`)
      .on('broadcast', { event: 'chuyen_moi' }, (payload) => {
        Alert.alert('🔔 LỆNH ĐIỀU ĐỘ MỚI', payload.payload.message || 'Bạn vừa có một lịch trình chuyến xe mới được phân công!');
        fetchCurrentTrip();
      })
      .on('broadcast', { event: 'huy_chuyen' }, (payload) => {
        Alert.alert('🚨 THÔNG BÁO HỦY LỊCH', payload.payload.message || 'Một lịch trình chuyến xe của bạn đã bị văn phòng thu hồi!');
        setCurrentTrip(null);
        setOrders([]);
        setDsBaoCaoChuyen([]);
      })
      .subscribe();

    return () => {
      if (supabase) {
        supabase.removeChannel(bieuDoRealtimeApp);
        supabase.removeChannel(kenhThongBaoCongViec);
      }
    };
  }, [driverInfo]);
  // --- 5. Tuyệt chiêu tự động hóa: Quét GPS live khi chọn loại đơn ---
  const handleKichHoatFormBaoCao = async (loaiDonMoi) => {
    setLoaiBaoCao(loaiDonMoi);
    setViTri('Đang tự động quét tọa độ GPS live...');
    setLoadingGpsNgam(true);
    setIsModalOpen(true);

    try {
      const { status } = await require('expo-location').requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setViTri('Bị chặn quyền định vị GPS!');
        setLoadingGpsNgam(false);
        return;
      }
      const location = await require('expo-location').getCurrentPositionAsync({ accuracy: require('expo-location').Accuracy.Balanced, timeout: 6000 });
      if (location && location.coords) {
        setViTri(`${location.coords.latitude.toFixed(5)}, ${location.coords.longitude.toFixed(5)}`);
      } else {
        setViTri('Không thể bốc tọa độ tự động');
      }
    } catch (err) {
      setViTri('Lỗi quét GPS ngầm hoặc thiết bị tắt định vị');
    } finally {
      setLoadingGpsNgam(false);
    }
  };

  // --- 6. Kích hoạt xuất phát chặng đầu cho tài xế (Bổ sung phát tín hiệu Broadcast live về Web Admin) ---
  const handleNextStatus = () => {
    if (!currentTrip || !currentTrip.id) return;
    if (String(currentTrip.trang_thai_chuyen || '').toLowerCase().trim() !== 'cho_chay') {
      Alert.alert('Thông báo', 'Hành trình đang vận hành. Các chặng tiếp theo sẽ do Văn phòng Điều hành quản lý.');
      return;
    }
    
    axiosMobile.put(`chuyen/xuat-phat/${currentTrip.id}`)
      .then(async () => {
        // 🌟 [REALTIME BỔ SUNG]: Phát tín hiệu Broadcast đẩy thông tin lên Web Admin đổi màu bảng theo dõi ngay lập tức
        await supabase.channel('kenh-dong-bo-truc-quynh').send({
          type: 'broadcast',
          event: 'chuyen_xuat_phat',
          payload: { 
            message: `Tài xế đã bấm lệnh xuất bến cho hành trình chuyến xe mã CH${currentTrip.id}!`,
            id_chuyen: currentTrip.id 
          }
        }).catch(err => console.log("⚠️ Lỗi gửi lệnh Broadcast xuất phát:", err.message));

        Alert.alert('Thành công', '🚀 Xe của bạn đã chính thức xuất bến, bắt đầu hành trình!');
        fetchCurrentTrip();
      })
      .catch((err) => {
        console.error("Lỗi sập lệnh xuất bến live:", err);
        Alert.alert('Lỗi', 'Không thể kết nối máy chủ để kích hoạt xuất phát.');
      });
  };
  // --- 7. Kích hoạt máy ảnh chụp và tự động nén (Đồng bộ SDK mới khử WARN) ---
  const handleChupAnhHienTruongLive = async () => {
    const { status } = await require('expo-image-picker').requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Lỗi quyền', 'Hệ thống cần quyền máy ảnh để chụp ảnh hóa đơn!');
      return;
    }
    const result = await require('expo-image-picker').launchCameraAsync({
      mediaTypes: ['images'], // 🌟 SỬA ĐỒNG BỘ KHỬ WARN THEO LOG CỦA BẠN
      allowsEditing: false,
      quality: 0.4, 
      maxWidth: 1200,
      maxHeight: 1200
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const uriMoi = result.assets[0].uri;
      setDanhSachAnhTheoLoai((prev) => {
        const doiTuongMoi = { ...prev };
        doiTuongMoi[loaiBaoCao] = [...(prev[loaiBaoCao] || []), uriMoi];
        return doiTuongMoi;
      });
    }
  };

  // --- 8. Mở bộ sưu tập thư viện điện thoại (Đồng bộ SDK mới khử WARN) ---
  const handleChonAnhTuThuVienLive = async () => {
    const { status } = await require('expo-image-picker').requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Lỗi quyền', 'Hệ thống cần quyền truy cập bộ sưu tập để chọn ảnh chứng từ!');
      return;
    }
    const result = await require('expo-image-picker').launchImageLibraryAsync({
      mediaTypes: ['images'], // 🌟 SỬA ĐỒNG BỘ KHỬ WARN THEO LOG CỦA BẠN
      allowsMultipleSelection: true,
      quality: 0.4,
      maxWidth: 1200,
      maxHeight: 1200
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const cacUriMoi = result.assets.map((asset) => asset.uri);
      setDanhSachAnhTheoLoai((prev) => {
        const doiTuongMoi = { ...prev };
        doiTuongMoi[loaiBaoCao] = [...(prev[loaiBaoCao] || []), ...cacUriMoi];
        return doiTuongMoi;
      });
    }
  };

  const handleXoaAnhTrongMang = (indexXoa) => {
    setDanhSachAnhTheoLoai((prev) => {
      const doiTuongMoi = { ...prev };
      doiTuongMoi[loaiBaoCao] = (prev[loaiBaoCao] || []).filter((_, idx) => idx !== indexXoa);
      return doiTuongMoi;
    });
  };

  // --- 9. Thuật toán đóng gói FormData gửi dữ liệu nhị phân lên Backend ---
  async function handleGuiDonBaoCaoLive() {
    if (loadingGpsNgam) {
      Alert.alert('Chờ hệ thống', 'Đang đợi chip GPS quét tọa độ live, vui lòng đợi trong giây lát!');
      return;
    }
    setSubmitting(true);

    const soTienThucTe = ['len_hang', 'xuong_hang'].includes(loaiBaoCao) ? 0 : soTien;

    const formData = new FormData();
    formData.append('idLichTrinh', currentTrip.id);
    formData.append('idNhanSu', driverInfo?.ma_nhan_su || '');
    formData.append('loaiBaoCao', loaiBaoCao);
    formData.append('viTriGps', viTri);
    formData.append('soLitDau', loaiBaoCao === 'do_dau' ? parseFloat(soLitDau || 0) : 0);
    formData.append('soTienChiPhi', soTienThucTe ? parseFloat(soTienThucTe) : 0);
    formData.append('ghiChuChiTiet', ghiChu || `Hoạt động chặng: ${loaiBaoCao}`);

        // =========================================================================
    // 🎯 BẢN VÁ ĐỒNG BỘ: ÉP CHUẨN HEADER MULTIPART & AN TOÀN FILE TYPE KHỬ LỖI 400
    // Vị trí: Đoạn duyệt mảng ảnh và gọi axiosMobile.post trong handleGuiDonBaoCaoLive
    // =========================================================================
    const anhCuaPhanHeNay = danhSachAnhTheoLoai[loaiBaoCao] || [];
    
    anhCuaPhanHeNay.forEach((uriAnh, index) => {
      if (!uriAnh || typeof uriAnh !== 'string') return;

      const filename = uriAnh.split('/').pop();
      const match = /\.(\w+)$/.exec(filename);
      // 🌟 SỬA ĐỒNG BỘ: Kiểm tra an toàn sự tồn tại của index mảng match tránh lỗi undefined đuôi file
      const type = (match && match[1]) ? `image/${match[1]}` : 'image/jpeg';

      formData.append('hinh_anh_hien_truong', {
        uri: uriAnh,
        name: `baocao_${loaiBaoCao}_${index}_${filename}`,
        type: type
      });
    });

    // 🌟 SỬA ĐỒNG BỘ: Bắt buộc nhúng Header Multipart để Axios bọc gói nhị phân đẩy sang Node.js
    axiosMobile.post('bao-cao/nop-don', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      }
    })
      .then((res) => {
        // 🌟 BẢNG VÁ PHÒNG VỆ: Kiểm tra cả res.data.success hoặc cấu trúc phẳng tùy Backend trả về
        if (res.data && (res.data.success || res.data.id)) {
          Alert.alert('Đã gửi live', 'Hệ thống Trúc Quỳnh đã xác nhận đơn báo cáo và mảng ảnh gộp thành công!');
          setIsModalOpen(false);
          setViTri(''); 
          setSoLitDau(''); 
          setSoTien(''); 
          setGhiChu('');
          
          // Khử sạch mảng ảnh của phân hệ này sau khi đã nộp mây thành công
          setDanhSachAnhTheoLoai((prev) => {
            const doiTuongMoi = { ...prev };
            doiTuongMoi[loaiBaoCao] = [];
            return doiTuongMoi;
          });
          
          // Tải lại danh sách báo cáo live hiển thị ở bảng phía dưới
          if (currentTrip && currentTrip.id) {
            fetchBaoCaoTrongChuyen(currentTrip.id);
          }
        } else {
          Alert.alert('Thông báo', res.data?.message || 'Không thể xác định phản hồi từ máy chủ.');
        }
        setSubmitting(false);
      })
      .catch((err) => {
        console.log("Lỗi thực tế mạng LAN phát sinh ngầm:", err);
        const messageLoiThat = err.response?.data?.message || err.message || 'Mạng LAN nội bộ chập chờn';
        Alert.alert(
          'Lỗi truyền tải dữ liệu', 
          `Mã sự cố thực tế: ${messageLoiThat}\n\n(Vui lòng kiểm tra Server Backend đã cấu hình đón key 'hinh_anh_hien_truong' hay chưa)`
        );
        setSubmitting(false);
      });
  }

  // --- 10. Hàm mở form sửa chuẩn: Nạp sẵn thông tin mảng dữ liệu từ database ---
  const handleMoFormSuaBaoCao = (item) => {
    setSelectedBaoCaoId(item.id);
    setEditSoLitDau(item.noi_dung_chi_tiet?.soLitDau ? String(item.noi_dung_chi_tiet.soLitDau) : '');
    setEditSoTien(item.noi_dung_chi_tiet?.soTienChiPhi ? String(item.noi_dung_chi_tiet.soTienChiPhi) : '');
    setEditGhiChu(item.noi_dung_chi_tiet?.ghiChuChiTiet || item.ghi_chu_chi_tiet || '');
    setEditDanhSachAnh(item.noi_dung_chi_tiet?.hinhAnhChuyenLive || item.danh_sach_anh || []);
    setIsEditModalOpen(true);
  };
  // --- 11. Hàm chụp ảnh live mới khi đang trong chế độ sửa đơn hàng ---
  const handleChupAnhKhiDangSua = async () => {
    const { status } = await require('expo-image-picker').requestCameraPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Lỗi quyền', 'Hệ thống cần quyền máy ảnh!'); return; }
    
    const result = await require('expo-image-picker').launchCameraAsync({
      mediaTypes: require('expo-image-picker').MediaTypeOptions.Images,
      quality: 0.4, maxWidth: 1200, maxHeight: 1200
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setEditDanhSachAnh((prev) => [...prev, result.assets[0].uri]);
    }
  };

  // --- 12. Hàm chọn ảnh bổ sung từ thư viện khi đang sửa đơn hàng ---
  const handleChonAnhTuThuVienKhiDangSua = async () => {
    const { status } = await require('expo-image-picker').requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Lỗi quyền', 'Hệ thống cần quyền truy cập bộ sưu tập!'); return; }
    
    const result = await require('expo-image-picker').launchImageLibraryAsync({
      mediaTypes: require('expo-image-picker').MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.4, maxWidth: 1200, maxHeight: 1200
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const cacUriMoi = result.assets.map((asset) => asset.uri);
      setEditDanhSachAnh((prev) => [...prev, ...cacUriMoi]);
    }
  };

  const handleXoaAnhKhiDangSua = (indexXoa) => {
    setEditDanhSachAnh((prev) => prev.filter((_, idx) => idx !== indexXoa));
  };

  // --- 13. Thuật toán gộp ảnh cũ/mới bọc gói nhị phân gửi lên Backend ---
  const handleLuuSuaBaoCaoLive = () => {
    if (!selectedBaoCaoId || !currentTrip) return;
    setUpdatingBaoCao(true);

    const formDataSua = new FormData();
    formDataSua.append('id_lich_trinh', currentTrip.id);
    
    const thongTinSoLieu = {
      soLitDau: editSoLitDau ? parseFloat(editSoLitDau) : 0,
      soTienChiPhi: editSoTien ? parseFloat(editSoTien) : 0,
      ghiChuChiTiet: editGhiChu || 'Tài xế đã cập nhật sửa đổi'
    };
    formDataSua.append('noi_dung_chi_tiet', JSON.stringify(thongTinSoLieu));

    const danhSachUrlAnhCu = [];

    editDanhSachAnh.forEach((uriAnh, index) => {
      if (!uriAnh || typeof uriAnh !== 'string') return;

      if (uriAnh.startsWith('http://') || uriAnh.startsWith('https://')) {
        danhSachUrlAnhCu.push(uriAnh); 
      } else {
        const filename = uriAnh.split('/').pop();
        const match = /\.(\w+)$/.exec(filename);
        const type = (match && match) ? `image/${match[1]}` : 'image/jpeg';
        
        formDataSua.append('hinh_anh_sua_doi_moi', {
          uri: uriAnh,
          name: `suabaocao_${index}_${filename}`,
          type: type
        });
      }
    });

    formDataSua.append('danh_sach_anh_cu_giu_lai', JSON.stringify(danhSachUrlAnhCu));

    axiosMobile.put(`chuyen/bao-cao-live/${selectedBaoCaoId}`, formDataSua, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
      .then((res) => {
        if (res.data && res.data.success) {
          Alert.alert('Thành công', 'Đã cập nhật lại thông tin số liệu và hình ảnh chứng từ chính xác!');
          setIsEditModalOpen(false);
          fetchBaoCaoTrongChuyen(currentTrip.id); 
        }
        setUpdatingBaoCao(false);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Không thể liên lạc hệ thống để chỉnh sửa.';
        Alert.alert('Cảnh báo lỗi', msg);
        setUpdatingBaoCao(false);
      });
  };
  // --- SỬA LẠI HÀM DỊCH NHÃN TRẠNG THÁI KHỚP THEO ẢNH DASHBOARD LIVE ---
  const getStatusLabel = (status) => {
    const statusClean = String(status || '').toLowerCase().trim();
    
    // Định dạng bản đồ nhãn chuẩn hóa
    const labels = { 
      'cho_chay': 'Chờ xuất bến', 
      'chieu_di': 'Chiều đi (Hàng đi)', 
      'dang_quay_dau': 'Đang quay đầu bốc hàng', 
      'đang quay đầu': 'Đang quay đầu bốc hàng',
      'chieu_ve': 'Chiều về (Hàng về)', 
      'hoan_thanh': 'Đã hoàn thành chuyến' 
    };

    if (labels[statusClean]) return labels[statusClean];
    
    // Bẫy lỗi nâng cao phòng trừ văn phòng gõ chữ có dấu hoặc viết hoa lộn xộn
    if (statusClean.includes('quay') || statusClean.includes('đầu') || statusClean.includes('dau')) {
      return 'Đang quay đầu bốc hàng';
    }
    if (statusClean.includes('ve') || statusClean.includes('về')) {
      return 'Chiều về (Hàng về)';
    }
    
    return 'Chờ xuất bến';
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
      <View style={styles.tripSection}>
        {fetchingTrip ? (
          <ActivityIndicator size="small" color="#0f172a" />
        ) : currentTrip ? (
          <View style={styles.cardActive}>
            <Text style={styles.cardHeaderActive}>🚚 LỊCH TRÌNH CHUYẾN XE LIVE</Text>
            <View style={styles.divider} />
            <Text style={styles.infoText}>Mã lịch trình: <Text style={styles.boldText}>CH{currentTrip.id}</Text></Text>
            <Text style={styles.infoText}>Biển kiểm soát: <Text style={styles.boldText}>{currentTrip.bks_xe || 'Chưa cập nhật'}</Text></Text>
            <Text style={styles.infoText}>Trạng thái: <Text style={[styles.boldText, { color: '#7f1d1d' }]}>{getStatusLabel(currentTrip.trang_thai_chuyen)}</Text></Text>
            <Text style={styles.infoText}>Ghi chú lộ trình: <Text style={styles.boldText}>{currentTrip.ghi_chu_lo_trinh || 'Lệnh xuất bến gốc'}</Text></Text>
            
            {/* 🌟 HỆ THỐNG ĐỒNG BỘ ĐƠN HÀNG PHẲNG LIVE TỪ WEB VĂN PHÒNG TRÚC QUỲNH */}
            <View style={styles.ordersContainer}>
              <Text style={styles.ordersTitle}>📦 DANH SÁCH ĐƠN HÀNG & TRẠNG THÁI CƯỚC</Text>
              {orders.length === 0 ? (
                <View style={styles.emptyOrderBox}>
                  <Text style={styles.emptyOrderText}>Chưa có thông tin đơn hàng cho chuyến này.</Text>
                </View>
              ) : (
                orders.map((order, index) => {
                  let badgeStyle = { backgroundColor: '#f8fafc', borderColor: '#cbd5e1', textStyle: { color: '#334155' } };
                  let labelNhomHang = '🚚 ĐƠN HÀNG';
                  
                  if (order.nhom_hang === 'hang_di' || order.nhomHang === 'hang_di') {
                    badgeStyle = { backgroundColor: '#eff6ff', borderColor: '#3b82f6', textStyle: { color: '#1e40af' } };
                    labelNhomHang = 'BJ HÀNG ĐI';
                  } else if (order.nhom_hang === 'hang_ve' || order.nhomHang === 'hang_ve') {
                    badgeStyle = { backgroundColor: '#f0fdf4', borderColor: '#22c55e', textStyle: { color: '#166534' } };
                    labelNhomHang = '🔁 HÀNG VỀ';
                  } else if (order.nhom_hang === 'hang_ghep' || order.nhomHang === 'hang_ghep') {
                    badgeStyle = { backgroundColor: '#fff7ed', borderColor: '#f97316', textStyle: { color: '#9a3412' } };
                    labelNhomHang = '📦 HÀNG GHÉP';
                  }

                  let statusColor = '#475569';
                  if (order.trang_thai_cuoc_no === 'Công Nợ') statusColor = '#ef4444';
                  else if (order.trang_thai_cuoc_no === 'Đã thanh toán') statusColor = '#22c55e';
                  else if (order.trang_thai_cuoc_no === 'Tiền Mặt') statusColor = '#3b82f6';

                  return (
                    <View key={index} style={[styles.orderCardItem, { backgroundColor: badgeStyle.backgroundColor, borderColor: badgeStyle.borderColor }]}>
                      <View style={styles.orderRowHeader}>
                        <Text style={[styles.orderBadgeText, badgeStyle.textStyle]}>{labelNhomHang}</Text>
                        <Text style={[styles.orderStatusText, { color: statusColor, fontWeight: 'bold' }]}>
                          📌 {order.trang_thai_cuoc_no || 'Chưa rõ'}
                        </Text>
                      </View>
                      <View style={styles.orderDivider} />
                      <Text style={styles.orderDetailText}>{order.chi_tiet_hang_hoa_va_cuoc || 'Chưa nhập chi tiết cước'}</Text>
                    </View>
                  );
                })
              )}
            </View>

            {/* HỆ THỐNG PHÂN PHỐI NÚT LỆNH HÀNH TRÌNH ĐỒNG BỘ */}
            {String(currentTrip.trang_thai_chuyen || '').toLowerCase().trim() !== 'cho_chay' ? (
              <View style={styles.reportGrid}>
                <TouchableOpacity style={[styles.btnAction, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#0f172a' }]} onPress={() => handleKichHoatFormBaoCao('do_dau')}>
                  <Text style={[styles.btnActionText, { color: '#0f172a' }]}>⛽ Đổ Dầu Xe</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnAction, { backgroundColor: '#0f172a' }]} onPress={() => handleKichHoatFormBaoCao('len_hang')}>
                  <Text style={styles.btnActionText}>📦 Báo Lên Hàng</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnAction, { backgroundColor: '#0f172a' }]} onPress={() => handleKichHoatFormBaoCao('xuong_hang')}>
                  <Text style={styles.btnActionText}>📉 Báo Xuống Hàng</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnAction, { backgroundColor: '#7f1d1d' }]} onPress={() => handleKichHoatFormBaoCao('phi_phat_sing')}>
                  <Text style={styles.btnActionText}>💵 Phí Phát Sinh</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.actionButton} onPress={handleNextStatus}>
                <Text style={styles.buttonText}>🚀 KÍCH HOẠT XUẤT PHÁT</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Hệ thống chưa ghi nhận lịch trình xuất bến nào.</Text>
            <TouchableOpacity style={styles.refreshButton} onPress={fetchCurrentTrip}>
              <Text style={styles.refreshButtonText}>KIỂM TRA LẠI</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      {/* KHỐI DANH SÁCH BÁO CÁO ĐỘNG TRONG CHUYẾN HIỆN TẠI */}
      {currentTrip && String(currentTrip.trang_thai_chuyen || '').toLowerCase().trim() !== 'hoan_thanh' && (
        <View style={styles.liveReportTableBox}>
          <Text style={styles.tableTitleText}>📋 DANH SÁCH BÁO CÁO TRONG CHUYẾN HIỆN TẠI</Text>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.headerCell, { flex: 2 }]}>Loại báo cáo</Text>
            <Text style={[styles.headerCell, { flex: 3 }]}>Thông số ghi nhận</Text>
            <Text style={[styles.headerCell, { flex: 1.5, textAlign: 'center' }]}>Thao tác</Text>
          </View>

          {dsBaoCaoChuyen.length === 0 ? (
            <View style={styles.emptyTableRow}>
              <Text style={styles.emptyTableText}>Chưa có dữ liệu báo cáo nào được nộp trong chuyến này.</Text>
            </View>
          ) : (
            dsBaoCaoChuyen.map((item, index) => (
              <View key={index} style={styles.tableBodyRow}>
                <View style={{ flex: 2 }}>
                  <Text style={styles.baoCaoTypeText}>
                    {item.loai_bao_cao === 'do_dau' && '⛽ Đổ Dầu Xe'}
                    {item.loai_bao_cao === 'len_hang' && '📦 Lên Hàng'}
                    {item.loai_bao_cao === 'xuong_hang' && '📉 Xuống Hàng'}
                    {item.loai_bao_cao === 'phi_phat_sinh' && '💵 Phí Phát Sinh'}
                  </Text>
                  <Text style={styles.timeMiniText}>
                    {item.created_at ? new Date(item.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}
                  </Text>
                </View>
                
                <View style={{ flex: 3, paddingRight: 4 }}>
                  {item.loai_bao_cao === 'do_dau' && (
                    <Text style={styles.tableBodyText}>Xăng dầu: {item.noi_dung_chi_tiet?.soLitDau || 0} Lít</Text>
                  )}
                  {Number(item.noi_dung_chi_tiet?.soTienChiPhi || item.so_tien || 0) > 0 && (
                    <Text style={styles.tableBodyText}>Chi phí: {Number(item.noi_dung_chi_tiet?.soTienChiPhi || item.so_tien).toLocaleString('vi-VN')} đ</Text>
                  )}
                  <Text style={styles.tableGhiChuText} numberOfLines={1}>
                    Nội dung: {item.ghi_chu_chi_tiet || item.ghi_chu_phat_sinh || 'N/A'}
                  </Text>
                </View>
                
                <View style={{ flex: 1.5, justifyContent: 'center', alignItems: 'center' }}>
                  <TouchableOpacity style={styles.btnTableEdit} onPress={() => handleMoFormSuaBaoCao(item)}>
                    <Text style={styles.btnTableEditText}>SỬA</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {/* KHỐI LỊCH SỬ CHUYẾN ĐI (ĐÃ HOÀN THÀNH VỀ BÃI) */}
      <View style={styles.cardHistoryBox}>
        <Text style={styles.historyTitleText}>📜 LỊCH SỬ CHUYẾN ĐI (ĐÃ HOÀN THÀNH)</Text>
        {tripHistory.length === 0 ? (
          <Text style={styles.emptyHistoryText}>Chưa có lịch sử chuyến đi nào hoàn thành.</Text>
        ) : (
          tripHistory.map((item, index) => (
            <View key={index} style={styles.historyItem}>
              <Text style={styles.boldText}>Chuyến xe #CH{item.id}</Text>
              <Text style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>Biển số: {item.bks_xe || 'N/A'} - {item.ghi_chu_lo_trinh || 'Hoàn thành'}</Text>
            </View>
          ))
        )}
      </View>
      {/* POPUP MODAL 1: TẠO MỚI BÁO CÁO CỦA TÀI XẾ KHỞI HÀNH */}
      <Modal visible={isModalOpen} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>
                {loaiBaoCao === 'do_dau' && '⛽ BÁO CÁO ĐỔ DẦU DỌC ĐƯỜNG'}
                {loaiBaoCao === 'len_hang' && '📦 BÁO XUẤT BẾN LÊN HÀNG'}
                {loaiBaoCao === 'xuong_hang' && '📉 BÁO GIAO HÀNG XUỐNG HÀNG'}
                {loaiBaoCao === 'phi_phat_sinh' && '💵 BÁO CHI PHÍ PHÁT SINH DỌC ĐƯỜNG'}
              </Text>

              <Text style={styles.label}>Vị trí địa điểm hệ thống tự khóa (*):</Text>
              <View style={{ position: 'relative', justifyContent: 'center' }}>
                <TextInput style={[styles.input, { paddingRight: 40, color: loadingGpsNgam ? '#94a3b8' : '#0f172a' }]} editable={false} value={viTri} />
                {loadingGpsNgam && <ActivityIndicator size="small" color="#0f172a" style={{ position: 'absolute', right: 12 }} />}
              </View>

              {loaiBaoCao === 'do_dau' && (
                <View>
                  <Text style={styles.label}>Số lít dầu vừa nạp thêm (*):</Text>
                  <TextInput style={styles.input} placeholder="Ví dụ: 120" keyboardType="numeric" value={soLitDau} onChangeText={setSoLitDau} />
                </View>
              )}

              {loaiBaoCao !== 'len_hang' && loaiBaoCao !== 'xuong_hang' && (
                <View>
                  <Text style={styles.label}>Số tiền phát sinh thực tế (VNĐ):</Text>
                  <TextInput style={styles.input} placeholder="Ví dụ: 500000" keyboardType="numeric" value={soTien} onChangeText={setSoTien} />
                </View>
              )}

              <Text style={styles.label}>Hình ảnh minh chứng chứng từ (*):</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
                <TouchableOpacity style={[styles.cameraBox, mangAnhHienHanh.length > 0 && styles.cameraBoxActive]} onPress={handleChupAnhHienTruongLive}>
                  <Text style={styles.cameraBoxText}>📷 Chụp Ảnh Live</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.cameraBox, mangAnhHienHanh.length > 0 && styles.cameraBoxActive]} onPress={handleChonAnhTuThuVienLive}>
                  <Text style={styles.cameraBoxText}>🖼️ Chọn Thư Viện</Text>
                </TouchableOpacity>
              </View>

              {mangAnhHienHanh.length > 0 && (
                <View style={{ marginTop: 8 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {mangAnhHienHanh.map((_, index) => (
                      <TouchableOpacity key={index} style={styles.imageBadge} onPress={() => handleXoaAnhTrongMang(index)}>
                        <Text style={{ fontSize: 11, color: '#ffffff', fontWeight: '700' }}>Ảnh {index + 1} ✕</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              <Text style={styles.label}>Diễn giải nội dung chi tiết:</Text>
              <TextInput style={[styles.input, { height: 60 }]} multiline placeholder="Ghi cụ thể lý do phát sinh..." value={ghiChu} onChangeText={setGhiChu} />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#0f172a' }]} onPress={() => setIsModalOpen(false)}>
                  <Text style={[styles.buttonText, { color: '#0f172a' }]}>Đóng lại</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#0f172a' }]} onPress={handleGuiDonBaoCaoLive} disabled={submitting}>
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Nộp dữ liệu</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* POPUP MODAL 2: CHỈNH SỬA NHANH SỐ LIỆU VÀ KHO ẢNH CHỨNG TỪ LIVE */}
      <Modal visible={isEditModalOpen} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>🛠️ CHỈNH SỬA SỐ LIỆU BÁO CÁO</Text>
              
              {editSoLitDau !== '' && (
                <View>
                  <Text style={styles.label}>Chỉnh sửa số lít dầu:</Text>
                  <TextInput style={styles.input} keyboardType="numeric" value={editSoLitDau} onChangeText={setEditSoLitDau} />
                </View>
              )}

              {editSoTien !== '' && (
                <View>
                  <Text style={styles.label}>Chỉnh sửa số tiền chi phí (VNĐ):</Text>
                  <TextInput style={styles.input} keyboardType="numeric" value={editSoTien} onChangeText={setEditSoTien} />
                </View>
              )}

              <Text style={styles.label}>Chỉnh sửa diễn giải nội dung chi tiết:</Text>
              <TextInput style={[styles.input, { height: 60 }]} multiline value={editGhiChu} onChangeText={setEditGhiChu} />

              {/* 📷 PHÂN HỆ QUẢN LÝ VÀ CHỈNH SỬA HÌNH ẢNH CHỨNG TỪ LIVE TẠI CHỖ */}
              <Text style={styles.label}>Hình ảnh minh chứng chứng từ:</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
                <TouchableOpacity style={[styles.cameraBox, { width: '48.5%', height: 44 }]} onPress={handleChupAnhKhiDangSua}>
                  <Text style={styles.cameraBoxText}>📷 Chụp Ảnh Live</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.cameraBox, { width: '48.5%', height: 44 }]} onPress={handleChonAnhTuThuVienKhiDangSua}>
                  <Text style={styles.cameraBoxText}>🖼️ Chọn Thư Viện</Text>
                </TouchableOpacity>
              </View>

              {/* KHỐI HIỂN THỊ DANH SÁCH MẢNG ẢNH ĐANG SỬA */}
              {editDanhSachAnh && editDanhSachAnh.length > 0 && (
                <View style={{ marginTop: 10 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 6 }}>
                    Mảng ảnh chứng từ hiện tại (Bấm vào để xóa bớt):
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {editDanhSachAnh.map((uriAnh, idx) => (
                      <TouchableOpacity key={idx} style={[styles.imageBadge, { backgroundColor: '#7f1d1d', flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={() => handleXoaAnhKhiDangSua(idx)}>
                        <Text style={{ fontSize: 11, color: '#ffffff', fontWeight: '700' }}>Ảnh {idx + 1} ✕</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#0f172a' }]} onPress={() => setIsEditModalOpen(false)}>
                  <Text style={[styles.buttonText, { color: '#0f172a' }]}>Hủy bỏ</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#7f1d1d' }]} onPress={handleLuuSuaBaoCaoLive} disabled={updatingBaoCao}>
                  {updatingBaoCao ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Cập nhật lại</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  scrollContainer: { padding: 16, backgroundColor: '#f8fafc' },
  cardActive: { backgroundColor: '#fef08a', padding: 16, borderWidth: 1, borderColor: '#eab308', borderRadius: 2 },
  cardHeaderActive: { fontSize: 13, fontWeight: '800', color: '#854d0e', letterSpacing: 0.5 },
  divider: { height: 2, backgroundColor: '#eab308', marginVertical: 12 },
  infoText: { fontSize: 15, color: '#1e293b', marginBottom: 8, letterSpacing: 0.2 },
  boldText: { fontWeight: '700', color: '#0f172a' },
  tripSection: { marginVertical: 4 },
  emptyCard: { backgroundColor: '#ffffff', padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 2 },
  emptyText: { fontSize: 14, color: '#475569', textAlign: 'center', marginBottom: 16 },
  refreshButton: { borderWidth: 1, borderColor: '#0f172a', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 2 },
  refreshButtonText: { color: '#0f172a', fontSize: 12, fontWeight: '700' },
  actionButton: { backgroundColor: '#0f172a', paddingVertical: 12, alignItems: 'center', marginTop: 16, borderRadius: 2 },
  buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '700', textAlign: 'center', letterSpacing: 0.5 },

  // 🌟 ĐỒNG BỘ CSS KHỐI THÊ CƯỚC VÀ ĐƠN HÀNG PHẲNG LIVE TÀI XẾ
  ordersContainer: { marginTop: 14, backgroundColor: '#ffffff', padding: 12, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 2, marginBottom: 12 },
  ordersTitle: { fontSize: 11, fontWeight: '800', color: '#0f172a', marginBottom: 10, letterSpacing: 0.3 },
  emptyOrderBox: { padding: 10, backgroundColor: '#f8fafc', alignItems: 'center' },
  emptyOrderText: { fontSize: 12, color: '#64748b', fontStyle: 'italic' },
  orderCardItem: { padding: 12, borderWidth: 1, borderRadius: 2, marginBottom: 8 },
  orderRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderBadgeText: { fontSize: 11, fontWeight: '800' },
  orderStatusText: { fontSize: 11 },
  orderDivider: { height: 1, backgroundColor: 'rgba(15,23,42,0.08)', marginVertical: 8 },
  orderDetailText: { fontSize: 13, color: '#0f172a', lineHeight: 18, fontWeight: '600' },

  // BẢNG DANH SÁCH BÁO CÁO PHẲNG DỌC ĐƯỜNG LIVE
  liveReportTableBox: { backgroundColor: '#ffffff', padding: 14, borderWidth: 1, borderColor: '#0f172a', marginTop: 14, borderRadius: 2 },
  tableTitleText: { fontSize: 12, fontWeight: '800', color: '#0f172a', marginBottom: 12, letterSpacing: 0.3 },
  tableHeaderRow: { flexDirection: 'row', backgroundColor: '#0f172a', padding: 8, borderRadius: 0 },
  headerCell: { fontSize: 11, fontWeight: '700', color: '#ffffff' },
  emptyTableRow: { padding: 14, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#cbd5e1' },
  emptyTableText: { fontSize: 12, color: '#64748b', fontStyle: 'italic' },
  tableBodyRow: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', alignItems: 'center' },
  baoCaoTypeText: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  timeMiniText: { fontSize: 10, color: '#64748b', marginTop: 2 },
  tableBodyText: { fontSize: 12, fontWeight: '600', color: '#0f172a' },
  tableGhiChuText: { fontSize: 11, color: '#475569', marginTop: 2 },
  btnTableEdit: { backgroundColor: '#0f172a', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 0 },
  btnTableEditText: { fontSize: 11, color: '#ffffff', fontWeight: '800' },

  cardHistoryBox: { backgroundColor: '#ffffff', padding: 16, borderWidth: 1, borderColor: '#cbd5e1', marginTop: 14, borderRadius: 2 },
  historyTitleText: { fontSize: 13, fontWeight: '800', color: '#334155', marginBottom: 10, letterSpacing: 0.3 },
  emptyHistoryText: { color: '#64748b', fontSize: 12, fontStyle: 'italic' },
  historyItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  btnAction: { width: '48.5%', padding: 12, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  btnActionText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  
  // POPUP MODAL VÀ Ô NHẬP LIỆU PHẲNG VỚI KHUNG VUÔNG VỨC
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', padding: 16 },
  modalScrollContent: { paddingVertical: 20, justifyContent: 'center' },
  modalContent: { backgroundColor: '#ffffff', padding: 20, borderWidth: 1, borderColor: '#0f172a', borderRadius: 2 },
  modalTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a', marginBottom: 16, textAlign: 'center', letterSpacing: 0.5 },
  label: { fontSize: 12, fontWeight: '700', color: '#1e293b', marginBottom: 4, marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#0f172a', padding: 10, backgroundColor: '#ffffff', fontSize: 14, color: '#0f172a', borderRadius: 0 },
  cameraBox: { width: '48.5%', height: 50, borderWidth: 1, borderStyle: 'dashed', borderColor: '#0f172a', borderRadius: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff' },
  cameraBoxActive: { borderStyle: 'solid', backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  cameraBoxText: { fontSize: 12, fontWeight: '700', color: '#0f172a' },
  imageBadge: { backgroundColor: '#7f1d1d', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 0 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 20 },
  modalBtn: { flex: 1, padding: 12, alignItems: 'center', borderRadius: 2 }
});
