import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import morgan from 'morgan';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // HTTP Request Logging with Morgan
  app.use(
    morgan(
      process.env.NODE_ENV === 'production'
        ? 'combined'
        : 'dev',
    ),
  );

  // Global prefix
  app.setGlobalPrefix('api');


  // CORS
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('SmartRide API')
    .setDescription(
      'SmartRide — Nền tảng ghép xe chung liên tỉnh theo lịch trình',
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'Authorization',
        in: 'header',
      },
      'access-token',
    )
    .addTag('Auth', 'OTP đăng ký/đăng nhập, JWT refresh')
    .addTag('Users', 'Hồ sơ người dùng')
    .addTag('Drivers', 'Đăng ký tài xế, xác minh giấy tờ')
    .addTag('Vehicles', 'Quản lý phương tiện')
    .addTag('Trips', 'Đăng chuyến, quản lý vòng đời chuyến')
    .addTag('Trip Requests', 'Tìm kiếm chuyến & đăng yêu cầu')
    .addTag('Bookings', 'Đặt chỗ & quản lý đặt chỗ')
    .addTag('Payments', 'Thanh toán')
    .addTag('Ratings', 'Đánh giá hai chiều')
    .addTag('Tracking', 'Theo dõi hành trình realtime')
    .addTag('Notifications', 'Thông báo in-app')
    .addTag('Matching', 'Matching Engine')
    .addTag('Admin', 'Quản trị hệ thống')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`🚀 SmartRide API running on http://localhost:${port}`);
  console.log(`📖 Swagger docs at http://localhost:${port}/api/docs`);
}

await bootstrap();
