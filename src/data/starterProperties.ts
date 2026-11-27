import type { PropertyType } from '../types/property';

export interface StarterPropertyTemplate {
  id: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  listingType: 'sale' | 'rent';
  status: 'available' | 'reserved' | 'sold';
  visibility: 'public' | 'hidden';
  price: number;
  areaSqm: number;
  landSqw: number;
  bedrooms: number;
  bathrooms: number;
  parkingSpaces: number;
  province: string;
  district: string;
  addressSummary: string;
  imageUrl: string;
  imageUrls: string[];
  highlights: string[];
  featured: boolean;
}

export const PRESET_ARCHITECTURAL_IMAGES: { label: string; url: string }[] = [
  {
    label: 'พูลวิลล่าโมเดิร์นทรอปิคอล',
    url: '/src/assets/images/hero_modern_villa_1795795203028.jpg',
  },
  {
    label: 'เพนท์เฮาส์วิวเมืองสุขุมวิท',
    url: '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
  },
  {
    label: 'บ้านเดี่ยวสถาปัตยกรรมคอนกรีต-ไม้สัก',
    url: '/src/assets/images/prop_thonglor_residence_1795795204394.jpg',
  },
  {
    label: 'วิลล่าริมผาวิวทะเลอันดามัน',
    url: '/src/assets/images/prop_phuket_seaview_1795795204710.jpg',
  },
  {
    label: 'ทาวน์โฮมบูทีคย่านอารีย์',
    url: '/src/assets/images/prop_ari_townhome_1795795205284.jpg',
  },
  {
    label: 'คฤหาสน์ร่วมสมัยเชียงใหม่',
    url: '/src/assets/images/prop_chiangmai_estate_1795795205651.jpg',
  },
];

export const STARTER_PROPERTIES: StarterPropertyTemplate[] = [
  {
    id: 'prop-phuket-emerald-villa',
    title: 'ดิ เอเมอรัลด์ ฮิลล์ไซด์ พูลวิลล่า ลายัน',
    description:
      'พูลวิลล่าระดับลักชัวรีออกแบบในสไตล์โมเดิร์นทรอปิคอล ใช้วัสดุหินปูนธรรมชาติและไม้สักทองเกรดสถาปัตยกรรม กระจกนิรภัยสูงจรดฝ้าเปิดรับวิวทะเลอันดามันและแสงอาทิตย์ยามเย็น พร้อมสระว่ายน้ำระบบน้ำเกลือไร้ขอบและสวนส่วนตัวอันเงียบสงบ',
    propertyType: 'villa',
    listingType: 'sale',
    status: 'available',
    visibility: 'public',
    price: 68500000,
    areaSqm: 620,
    landSqw: 280,
    bedrooms: 5,
    bathrooms: 6,
    parkingSpaces: 4,
    province: 'ภูเก็ต',
    district: 'ถลาง',
    addressSummary: 'หาดลายัน ตำบลเชิงทะเล อำเภอถลาง',
    imageUrl: '/src/assets/images/hero_modern_villa_1795795203028.jpg',
    imageUrls: [
      '/src/assets/images/hero_modern_villa_1795795203028.jpg',
      '/src/assets/images/prop_phuket_seaview_1795795204710.jpg',
      '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
    ],
    highlights: [
      'สระว่ายน้ำระบบเกลือแบบไร้ขอบ 14 เมตร',
      'วิวทะเลอันดามันและภูเขาแบบพาโนรามา',
      'ครัวฝรั่งและครัวไทยแยกเป็นสัดส่วน',
      'โฉนดครุฑแดงพร้อมโอนกรรมสิทธิ์',
    ],
    featured: true,
  },
  {
    id: 'prop-sukhumvit-sky-penthouse',
    title: 'สุขุมวิท สกายไลน์ ดูเพล็กซ์ เพนท์เฮาส์',
    description:
      'เพนท์เฮาส์บนชั้นสูงสุดใจกลางสุขุมวิท มอบความเป็นส่วนตัวด้วยลิฟต์ส่วนตัวถึงหน้าห้อง พื้นที่นั่งเล่นเพดานสูงโปร่งเชื่อมต่อระเบียงชมวิวเมืองกรุงเทพฯ และโค้งแม่น้ำเจ้าพระยา ตกแต่งด้วยหินทราเวอร์ทีนและเฟอร์นิเจอร์บิลต์อินระดับไฮเอนด์',
    propertyType: 'condo',
    listingType: 'sale',
    status: 'available',
    visibility: 'public',
    price: 42900000,
    areaSqm: 268,
    landSqw: 0,
    bedrooms: 3,
    bathrooms: 4,
    parkingSpaces: 3,
    province: 'กรุงเทพมหานคร',
    district: 'วัฒนา',
    addressSummary: 'ซอยสุขุมวิท 24 ใกล้ BTS พร้อมพงษ์ 350 เมตร',
    imageUrl: '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
    imageUrls: [
      '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
      '/src/assets/images/prop_thonglor_residence_1795795204394.jpg',
    ],
    highlights: [
      'ลิฟต์ส่วนตัว Private Lift Lobby',
      'ที่จอดรถประจำ 3 คันพร้อมจุดชาร์จ EV',
      'วิวทิศใต้-ตะวันตกไม่โดนบล็อก',
      'เดินถึง EmSphere และ EmQuartier เพียง 4 นาที',
    ],
    featured: true,
  },
  {
    id: 'prop-thonglor-courtyard-house',
    title: 'ทองหล่อ เรสซิเดนซ์ คอร์ทยาร์ด วิลล่า',
    description:
      'บ้านเดี่ยว 3 ชั้นออกแบบโดยสถาปนิกชั้นนำ ผสานคอนกรีตเปลือยผิวเรียบกับระแนงไม้สักกันแดดธรรมชาติ โอบล้อมคอร์ทยาร์ดสวนสีเขียวและสระว่ายน้ำกลางบ้าน ตอบโจทย์ครอบครัวที่ต้องการความสงบใจกลางย่านไลฟ์สไตล์ทองหล่อ',
    propertyType: 'house',
    listingType: 'sale',
    status: 'available',
    visibility: 'public',
    price: 55000000,
    areaSqm: 480,
    landSqw: 112,
    bedrooms: 4,
    bathrooms: 5,
    parkingSpaces: 4,
    province: 'กรุงเทพมหานคร',
    district: 'วัฒนา',
    addressSummary: 'ซอยทองหล่อ 13 แขวงคลองตันเหนือ',
    imageUrl: '/src/assets/images/prop_thonglor_residence_1795795204394.jpg',
    imageUrls: [
      '/src/assets/images/prop_thonglor_residence_1795795204394.jpg',
      '/src/assets/images/hero_modern_villa_1795795203028.jpg',
      '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
    ],
    highlights: [
      'ลิฟต์โดยสารภายในบ้านรองรับผู้สูงอายุ',
      'ระบบกรองอากาศ ERV และ Smart Home ทั้งหลัง',
      'สระว่ายน้ำส่วนตัวระบบน้ำแร่',
      'เข้าออกได้ทั้งถนนสุขุมวิทและเพชรบุรี',
    ],
    featured: false,
  },
  {
    id: 'prop-kamala-ocean-villa',
    title: 'กมลา ซีวิว เทอร์เรซ พูลวิลล่า',
    description:
      'วิลล่าตากอากาศบนเนินเขาส่วนตัวเหนืออ่าวกมลา โดดเด่นด้วยระเบียงหินธรรมชาติขนาดกว้างขวางและศาลาไม้สักสำหรับพักผ่อนรับลมทะเล เหมาะทั้งสำหรับอยู่อาศัยระยะยาวและปล่อยเช่าสร้างผลตอบแทนระดับพรีเมียม',
    propertyType: 'villa',
    listingType: 'sale',
    status: 'reserved',
    visibility: 'public',
    price: 79000000,
    areaSqm: 710,
    landSqw: 320,
    bedrooms: 6,
    bathrooms: 7,
    parkingSpaces: 4,
    province: 'ภูเก็ต',
    district: 'กะทู้',
    addressSummary: 'ถนนเลียบหาดกมลา ตำบลกมลา อำเภอกะทู้',
    imageUrl: '/src/assets/images/prop_phuket_seaview_1795795204710.jpg',
    imageUrls: [
      '/src/assets/images/prop_phuket_seaview_1795795204710.jpg',
      '/src/assets/images/hero_modern_villa_1795795203028.jpg',
    ],
    highlights: [
      'วิวอ่าวกมลา 270 องศาไม่มีสายไฟบดบัง',
      'ห้องดูหนังและห้องฟิตเนสส่วนตัว',
      'มีทีมบริหารจัดการดูแลวิลล่ามืออาชีพ',
      'ห่างจากสนามบินภูเก็ตเพียง 35 นาที',
    ],
    featured: false,
  },
  {
    id: 'prop-ari-nordic-townhome',
    title: 'อารีย์ บูทีค ทาวน์โฮม สวนดาดฟ้า',
    description:
      'ทาวน์โฮมหน้ากว้าง 6.5 เมตรในซอยเงียบสงบย่านอารีย์ ตกแต่งสไตล์เรียบหรูอบอุ่นด้วยกรอบหน้าต่างเหล็กสีบรอนซ์และระเบียงสวนสีเขียวทุกชั้น เหมาะสำหรับทำโฮมออฟฟิศระดับผู้บริหารหรือที่อยู่อาศัยสำหรับครอบครัวยุคใหม่',
    propertyType: 'townhome',
    listingType: 'sale',
    status: 'available',
    visibility: 'public',
    price: 24800000,
    areaSqm: 310,
    landSqw: 42,
    bedrooms: 4,
    bathrooms: 4,
    parkingSpaces: 2,
    province: 'กรุงเทพมหานคร',
    district: 'พญาไท',
    addressSummary: 'ซอยอารีย์สัมพันธ์ 5 ใกล้ BTS อารีย์',
    imageUrl: '/src/assets/images/prop_ari_townhome_1795795205284.jpg',
    imageUrls: [
      '/src/assets/images/prop_ari_townhome_1795795205284.jpg',
      '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg',
    ],
    highlights: [
      'สวน Rooftop Terrace พร้อมระบบรดน้ำอัตโนมัติ',
      'เพดานชั้นล่างสูง 3.4 เมตร ไม่อึดอัด',
      'ใกล้ทางด่วนพระราม 6 และโรงพยาบาลวิชัยยุทธ',
      'สายไฟลงใต้ดินหน้าโครงการ',
    ],
    featured: false,
  },
  {
    id: 'prop-chiangmai-lanna-estate',
    title: 'แม่ริม ล้านนา คอนเทมโพรารี เอสเตท',
    description:
      'คฤหาสน์ชั้นเดียวแบบ U-Shape โอบล้อมสนามหญ้าและต้นไม้ใหญ่กลางหุบเขาแม่ริม ผสมผสานผนังหินธรรมชาติ หลังคาหินชนวน และฝ้าไม้ซีดาร์อย่างลงตัว มอบบรรยากาศการพักผ่อนที่สงบและอากาศบริสุทธิ์ตลอดทั้งปี',
    propertyType: 'house',
    listingType: 'sale',
    status: 'available',
    visibility: 'public',
    price: 31500000,
    areaSqm: 440,
    landSqw: 450,
    bedrooms: 4,
    bathrooms: 5,
    parkingSpaces: 4,
    province: 'เชียงใหม่',
    district: 'แม่ริม',
    addressSummary: 'ตำบลริมใต้ อำเภอแม่ริม ใกล้โรงเรียนนานาชาติเปรม',
    imageUrl: '/src/assets/images/prop_chiangmai_estate_1795795205651.jpg',
    imageUrls: [
      '/src/assets/images/prop_chiangmai_estate_1795795205651.jpg',
      '/src/assets/images/prop_thonglor_residence_1795795204394.jpg',
    ],
    highlights: [
      'ที่ดินผืนใหญ่ 1 ไร่ 50 ตารางวา พร้อมโฉนด',
      'เฉลียงไม้รับลมชมวิวเทือกเขาดอยสุเทพ',
      'เรือนรับรองแขกแยกออกจากตัวบ้านหลัก',
      'ระบบโซลาร์เซลล์ขนาด 10 kW',
    ],
    featured: false,
  },
];
