// Feed a sequence of Metal frames directly to ffmpeg, avoiding a frame cache.
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 6) {fprintf(stderr,"render width height start frames samples\n"); return 1;}
    int w=atoi(argv[1]), h=atoi(argv[2]), begin=atoi(argv[3]), count=atoi(argv[4]), samples=atoi(argv[5]);
    id<MTLDevice> gpu=MTLCreateSystemDefaultDevice();
    if (!gpu) return 1;
    NSError *error=nil;
    NSString *code=[NSString stringWithContentsOfFile:@"design/objects.metal" encoding:NSUTF8StringEncoding error:&error];
    id<MTLLibrary> lib=[gpu newLibraryWithSource:code options:nil error:&error];
    if(!lib){NSLog(@"%@",error); return 1;}
    id<MTLComputePipelineState> pipe=[gpu newComputePipelineStateWithFunction:[lib newFunctionWithName:@"image"] error:&error];
    if(!pipe){NSLog(@"%@",error);return 1;}
    id<MTLCommandQueue> queue=[gpu newCommandQueue];
    id<MTLBuffer> data=[gpu newBufferWithLength:4*w*h options:MTLResourceStorageModeShared];
    for(int f=begin;f<begin+count;f++) @autoreleasepool {
      id<MTLCommandBuffer> command=[queue commandBuffer];
      id<MTLComputeCommandEncoder> encoder=[command computeCommandEncoder];
      [encoder setComputePipelineState:pipe];
      [encoder setBuffer:data offset:0 atIndex:0];
      int params[]={w,h,f,samples};
      [encoder setBytes:params length:sizeof(params) atIndex:1];
      [encoder dispatchThreads:MTLSizeMake(w,h,1) threadsPerThreadgroup:MTLSizeMake(16,8,1)];
      [encoder endEncoding]; [command commit]; [command waitUntilCompleted];
      if(command.error){NSLog(@"%@",command.error);return 1;}
      if (fwrite(data.contents,4,w*h,stdout)!=w*h) return 2;
    }
  }
  return 0;
}
