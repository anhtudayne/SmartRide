import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Global prefix
  app.setGlobalPrefix('api');

  // CORS
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // HTTP Request Logger Middleware — In log rõ ràng mỗi khi có request từ Frontend
  app.use((req: any, res: any, next: () => void) => {
    const start = Date.now();
    const { method, originalUrl } = req;
    res.on('finish', () => {
      const duration = Date.now() - start;
      const status = res.statusCode;
      const statusColor = status >= 400 ? '\x1b[31m' : status >= 300 ? '\x1b[33m' : '\x1b[32m';
      console.log(
        `\x1b[36m[HTTP]\x1b[0m ${new Date().toLocaleTimeString()} \x1b[1m${method}\x1b[0m ${originalUrl} ${statusColor}${status}\x1b[0m (${duration}ms)`,
      );
    });
    next();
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
  await app.listen(port, '0.0.0.0');
  // Tăng Keep-Alive timeout (> 60s) để tránh race-condition đóng socket sau 5s gây "Network Error" trên iOS NSURLSession
  const httpServer = app.getHttpServer();
  if (httpServer) {
    httpServer.keepAliveTimeout = 65000;
    httpServer.headersTimeout = 66000;
  }
  console.log(`🚀 SmartRide API running on http://0.0.0.0:${port} (LAN & Localhost)`);
  console.log(`📖 Swagger docs at http://localhost:${port}/api/docs`);
}

await bootstrap();
