import { Global, Module } from '@nestjs/common';
import { BranchScopeService } from './branch-scope.service';
import { ResourceAccessService } from './resource-access.service';
import { FaceMatchService } from './face-match.service';
@Global()
@Module({
    providers: [BranchScopeService, ResourceAccessService, FaceMatchService],
    exports: [BranchScopeService, ResourceAccessService, FaceMatchService],
})
export class CommonModule {
}
